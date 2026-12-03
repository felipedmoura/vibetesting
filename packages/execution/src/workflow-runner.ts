import { RunStatus, RunStepStatus, type RunErrorKey } from '@vibetesting/contracts';
import type { Step, Workflow } from '@vibetesting/workflow-schema';
import type { Page } from 'playwright-core';
import { executeStep, type StepContext } from './step-executor.ts';
import { NetworkRecorder, type RecordedRequest } from './network-recorder.ts';
import { TabTracker } from './tab-tracker.ts';
import { toStepError } from './step-error.ts';

export interface StepResult {
  stepId: string;
  position: number;
  status: RunStepStatus;
  errorKey: RunErrorKey | null;
  /** Expected and actual value of a failed assertion. */
  detail: { expected: string; actual: string } | null;
  /** Path returned by `RunHooks.onStepFailed`, e.g. a screenshot. */
  evidencePath: string | null;
  usedFallback: boolean;
  durationMs: number;
}

export interface RunHooks {
  /** Called before a step starts (not for disabled or skipped steps). */
  onStepStarted?(step: Step, position: number): void;
  /** Called after every step, including skipped ones, in order. */
  onStepFinished?(result: StepResult): void;
  /**
   * Called after a step passed, before the next one starts, and awaited (cut short by an abort).
   * Failures are ignored: it must not decide the outcome of the run.
   */
  afterStepPassed?(step: Step, position: number, page: Page): Promise<void>;
  /** Called when a step fails, while the page is still in the failing state. */
  /** `page` is the tab the step acted on. */
  onStepFailed?(step: Step, position: number, page: Page): Promise<string | null>;
  /** Aborting stops the run before the next step and ends it as cancelled. */
  signal?: AbortSignal;
  /**
   * Extra cancel check used when a step fails: the page may be gone (the user closed the
   * window) before the abort signal fires, and that is a cancel, not a failure.
   */
  isCancelled?(): boolean;
}

export interface RunOutcome {
  status: RunStatus;
  steps: StepResult[];
  /** Requests the browser made during the run. */
  requests: RecordedRequest[];
  /** Requests not recorded because the limit was reached. */
  droppedRequests: number;
}

/** Settles as soon as `signal` aborts, even if the underlying work is still running. */
function raceAbort<T>(work: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return work;
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new Error('Run cancelled'));
    if (signal.aborted) return onAbort();
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

/**
 * Replays a workflow in order. A failing step ends the run: the rest are
 * reported as skipped so the history always lists every step. Disabled steps
 * are skipped without failing the run. Aborting returns promptly; the step that was in
 * flight keeps running until the caller closes the browser.
 */
export async function runWorkflow(
  workflow: Workflow,
  context: StepContext,
  hooks: RunHooks = {},
): Promise<RunOutcome> {
  const tabs = new TabTracker(context.page);
  const network = new NetworkRecorder(context.page.context());
  const results: StepResult[] = [];
  let stopped: RunStatus | null = null;

  const record = (result: StepResult) => {
    results.push(result);
    hooks.onStepFinished?.(result);
  };

  for (const [position, step] of workflow.steps.entries()) {
    const skipped = (): StepResult => ({
      stepId: step.id,
      position,
      status: RunStepStatus.Skipped,
      errorKey: null,
      detail: null,
      evidencePath: null,
      usedFallback: false,
      durationMs: 0,
    });

    if (stopped === null && hooks.signal?.aborted) stopped = RunStatus.Cancelled;
    if (stopped !== null || !step.enabled) {
      record(skipped());
      continue;
    }

    hooks.onStepStarted?.(step, position);
    const startedAt = Date.now();
    try {
      const { usedFallback } = await raceAbort(
        executeStep(step, { ...context, page: tabs.active, tabs, network }),
        hooks.signal,
      );
      record({
        stepId: step.id,
        position,
        status: RunStepStatus.Passed,
        errorKey: null,
        detail: null,
        evidencePath: null,
        usedFallback,
        durationMs: Date.now() - startedAt,
      });
      await raceAbort(
        hooks.afterStepPassed?.(step, position, tabs.active) ?? Promise.resolve(),
        hooks.signal,
      ).catch(() => undefined);
    } catch (error) {
      // An abort closes the browser, which surfaces as a step error: it is a cancel, not a failure.
      if (hooks.signal?.aborted || hooks.isCancelled?.()) {
        stopped = RunStatus.Cancelled;
        record({ ...skipped(), durationMs: Date.now() - startedAt });
        continue;
      }
      const evidencePath = await hooks
        .onStepFailed?.(step, position, tabs.active)
        .catch(() => null);
      stopped = RunStatus.Failed;
      const failure = toStepError(error);
      record({
        stepId: step.id,
        position,
        status: RunStepStatus.Failed,
        errorKey: failure.key,
        detail: failure.detail ?? null,
        evidencePath: evidencePath ?? null,
        usedFallback: false,
        durationMs: Date.now() - startedAt,
      });
    }
  }

  tabs.dispose();
  network.dispose();
  return {
    status: stopped ?? RunStatus.Passed,
    steps: results,
    requests: [...network.entries()],
    droppedRequests: network.droppedCount,
  };
}
