import { mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import type { Page } from 'playwright-core';
import {
  ErrorCode,
  RpcNotification,
  RunStatus,
  ShellMethod,
  type RunEvidenceResource,
  type RunRequestsResource,
  type RunResource,
  type RunSummaryResource,
} from '@vibetesting/contracts';
import { runWorkflow, type StepResult } from '@vibetesting/execution';
import type { Database, WorkflowRun, WorkflowRunRepository } from '@vibetesting/storage';
import { stepVariableNames, type Step, type Workflow } from '@vibetesting/workflow-schema';
import { newId, type Clock } from '../clock.ts';
import { EngineError } from '../errors.ts';
import type { EventBus } from '../events/event-bus.ts';
import type { Logger } from '../logger.ts';
import { toRunResource, toRunSummaryResource } from '../resources/run-resource.ts';
import type { Notifier } from '../rpc/notifier.ts';
import type { ShellClient } from '../rpc/shell-client.ts';
import type { BrowserService } from './browser-service.ts';
import type { EnvironmentService, EnvironmentWithVariables } from './environment-service.ts';
import type { ArchiveService } from './archive-service.ts';
import type { DatasetService } from './dataset-service.ts';
import type { PageInspectorService } from './page-inspector-service.ts';
import type { WorkflowDetails, WorkflowService } from './workflow-service.ts';

export interface RunServiceOptions {
  /** App data directory; failure screenshots are written under `screenshots/`. */
  dataDir: string;
  /** Upper bound for locating a target and for each browser action. */
  stepTimeoutMs: number;
}

/** Largest evidence image `runs.evidence` returns (base64 must fit one protocol message). */
const MAX_EVIDENCE_BYTES = 700 * 1024;

/** The rows of a dataset still to be run after the current one. */
interface Batch {
  id: string;
  workflowId: string;
  headless: boolean;
  columns: string[];
  rows: string[][];
  /** 0-based index of the row the current run uses. */
  index: number;
  cancelled: boolean;
}

interface ActiveRun {
  batch?: Batch;
  run: WorkflowRun;
  controller: AbortController;
  /** Settles when the run is persisted as finished and the browser is closed. */
  finished: Promise<void>;
  /** The runner is done; closing the browser afterwards is not a user cancel. */
  runnerDone: boolean;
}

/**
 * Replays a workflow in the managed browser, one run at a time (the browser is
 * a single session), and keeps its history. `start` returns as soon as the
 * browser is open; progress arrives as notifications.
 */
export class RunService {
  private current: ActiveRun | null = null;
  private starting = false;

  constructor(
    private readonly options: RunServiceOptions,
    private readonly database: Database,
    private readonly workflows: WorkflowService,
    private readonly environments: EnvironmentService,
    private readonly runs: WorkflowRunRepository,
    private readonly browser: BrowserService,
    private readonly pages: PageInspectorService,
    private readonly datasets: DatasetService,
    private readonly archive: ArchiveService,
    private readonly shell: ShellClient,
    private readonly events: EventBus,
    private readonly notifier: Notifier,
    private readonly logger: Logger,
    private readonly clock: Clock,
  ) {
    // Closing the browser window mid-run is a cancel, not a failure of the page.
    events.on('BrowserClosed', () => {
      if (this.current && !this.current.runnerDone) this.current.controller.abort();
    });

    // Deleting a workflow, environment or project removes its runs; their screenshots go too.
    // Deferred so it runs after the deleting transaction committed (if it rolled back, the
    // runs still exist and nothing is removed).
    const sweepLater = () => queueMicrotask(() => this.removeOrphanEvidence());
    events.on('WorkflowDeleted', sweepLater);
    events.on('EnvironmentDeleted', sweepLater);
    events.on('ProjectDeleted', sweepLater);
    sweepLater();
  }

  /** Deletes screenshot folders whose run no longer exists. */
  removeOrphanEvidence(): void {
    const root = join(this.options.dataDir, 'screenshots');
    try {
      const known = new Set(this.runs.listIds());
      for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (entry.isDirectory() && !known.has(entry.name)) {
          rmSync(join(root, entry.name), { recursive: true, force: true });
        }
      }
    } catch (error) {
      // No screenshots yet, or a file is in use: leftovers are retried at the next deletion.
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        this.logger.warn('Could not remove leftover screenshots', { error });
      }
    }
  }

  list(workflowId: string): RunSummaryResource[] {
    this.workflows.get(workflowId);
    return this.runs.listByWorkflow(workflowId).map(toRunSummaryResource);
  }

  get(id: string): RunResource {
    return toRunResource(this.find(id), this.runs.listSteps(id));
  }

  /**
   * Starts a run. With a dataset, one run per row is started one after another
   * (a failing row does not stop the rest); the first run is returned and the
   * others are announced by `run.state_changed`.
   */
  async start(workflowId: string, headless: boolean, useDataset = false): Promise<RunResource> {
    if (this.current || this.starting) {
      throw new EngineError(ErrorCode.RunBusy, 'A run is already in progress');
    }
    this.starting = true;
    try {
      let batch: Batch | undefined;
      if (useDataset) {
        const { columns, rows } = this.datasets.get(workflowId);
        if (columns.length === 0 || rows.length === 0) {
          throw new EngineError(ErrorCode.DatasetEmpty, 'The dataset has no rows');
        }
        batch = { id: newId(), workflowId, headless, columns, rows, index: 0, cancelled: false };
      }
      return await this.launch(workflowId, headless, batch);
    } finally {
      this.starting = false;
    }
  }

  /** Opens the browser and begins one run; the caller holds the `starting` guard. */
  private async launch(
    workflowId: string,
    headless: boolean,
    batch: Batch | undefined,
  ): Promise<RunResource> {
    {
      const details = this.workflows.get(workflowId);
      this.archive.assertRunnable(details.record);
      const environment = this.environments.getWithVariables(details.record.environmentId);

      let page: Page | undefined;
      await this.browser.launch(
        environment.environment.id,
        (_context, launched) => {
          page = launched;
          return Promise.resolve();
        },
        { headless },
      );
      if (!page) throw new EngineError(ErrorCode.Internal, 'Browser page unavailable');

      const run: WorkflowRun = {
        id: newId(),
        workflowId,
        version: details.version.version,
        status: RunStatus.Running,
        startedAt: this.clock.now(),
        finishedAt: null,
        batchId: batch?.id ?? null,
        datasetRow: batch ? batch.index + 1 : null,
      };
      this.database.transaction(() => {
        this.runs.insert(run);
        this.events.dispatch({ type: 'RunStarted', run, workflow: details.record });
      });

      const controller = new AbortController();
      const active: ActiveRun = {
        run,
        controller,
        runnerDone: false,
        finished: Promise.resolve(),
        ...(batch ? { batch } : {}),
      };
      this.current = active;
      active.finished = this.execute(active, details, environment, page);
      this.notifier.notify(RpcNotification.RunStateChanged, toRunSummaryResource(run));
      return toRunResource(run, []);
    }
  }

  /** Stops the run and returns once it is recorded as cancelled. */
  async cancel(id: string): Promise<RunResource> {
    const active = this.current;
    if (!active || active.run.id !== id) {
      throw new EngineError(ErrorCode.RunNotRunning, 'That run is not in progress');
    }
    // Cancelling one run of a batch also cancels the rows that did not start yet.
    if (active.batch) active.batch.cancelled = true;
    active.controller.abort();
    await active.finished;
    return this.get(id);
  }

  requests(id: string): RunRequestsResource {
    this.find(id);
    const { requests, dropped } = this.runs.listRequests(id);
    return {
      dropped,
      requests: requests.map(({ method, url, resourceType, status, durationMs, failed }) => ({
        method,
        url,
        resourceType,
        status,
        durationMs,
        failed,
      })),
    };
  }

  evidence(runId: string, stepId: string): RunEvidenceResource {
    this.find(runId);
    const step = this.runs.listSteps(runId).find((candidate) => candidate.stepId === stepId);
    if (!step?.screenshotPath) {
      throw new EngineError(ErrorCode.RunEvidenceNotFound, 'No evidence for this step');
    }
    const file = resolve(this.options.dataDir, step.screenshotPath);
    // Paths come from the database, but never read outside the data directory.
    if (relative(resolve(this.options.dataDir), file).startsWith('..')) {
      throw new EngineError(ErrorCode.RunEvidenceNotFound, 'Evidence path is invalid');
    }
    try {
      if (statSync(file).size > MAX_EVIDENCE_BYTES) {
        throw new EngineError(ErrorCode.RunEvidenceNotFound, 'Evidence is too large');
      }
      return { mimeType: 'image/jpeg', dataBase64: readFileSync(file).toString('base64') };
    } catch (error) {
      if (error instanceof EngineError) throw error;
      throw new EngineError(ErrorCode.RunEvidenceNotFound, 'Evidence file is missing');
    }
  }

  /** Called on engine exit: stop a running replay and wait for it to be recorded. */
  async shutdown(): Promise<void> {
    const active = this.current;
    if (!active) return;
    if (active.batch) active.batch.cancelled = true;
    active.controller.abort();
    await active.finished.catch(() => undefined);
  }

  private find(id: string): WorkflowRun {
    const run = this.runs.findById(id);
    if (!run) throw EngineError.notFound(ErrorCode.RunNotFound, 'Run', id);
    return run;
  }

  private async execute(
    active: ActiveRun,
    details: WorkflowDetails,
    environment: EnvironmentWithVariables,
    page: Page,
  ): Promise<void> {
    const releaseSecrets: (() => void)[] = [];
    let status: RunStatus = RunStatus.Failed;
    try {
      const variables = await this.resolveVariables(
        details.workflow,
        environment,
        releaseSecrets,
        this.rowValues(active.batch),
      );
      const outcome = await runWorkflow(
        details.workflow,
        {
          page,
          baseUrl: environment.environment.baseUrl,
          timeoutMs: this.options.stepTimeoutMs,
          resolveVariable: (name) => Promise.resolve(variables.get(name)),
        },
        {
          signal: active.controller.signal,
          // The window closed (every tab is gone): a cancel, not a failure of the page.
          isCancelled: () => page.context().pages().length === 0,
          onStepFinished: (result) => this.recordStep(active.run, result),
          // Every opened page is read again so the editor can show it without a browser.
          afterStepPassed: (step, _position, current) =>
            step.type === 'navigate'
              ? this.pages.capture(environment.environment.id, step.url, current)
              : Promise.resolve(),
          onStepFailed: (step, _position, current) =>
            this.captureEvidence(active.run, step, current),
        },
      );
      status = outcome.status;
      this.runs.insertRequests(
        outcome.requests.map((request, position) => ({
          runId: active.run.id,
          position,
          ...request,
        })),
        outcome.droppedRequests,
      );
    } catch (error) {
      this.logger.error('Run crashed', { error, runId: active.run.id });
    } finally {
      active.runnerDone = true;
      for (const release of releaseSecrets) release();
      await this.finish(active, status);
    }
  }

  /** Plain variables come from the database; secrets are fetched from the shell, only those used. */
  private async resolveVariables(
    workflow: Workflow,
    environment: EnvironmentWithVariables,
    releaseSecrets: (() => void)[],
    overrides: ReadonlyMap<string, string>,
  ): Promise<Map<string, string>> {
    const used = new Set<string>();
    for (const step of workflow.steps) {
      if (!step.enabled) continue;
      for (const name of stepVariableNames(step)) used.add(name);
    }

    const values = new Map<string, string>();
    const secretNamesByRef = new Map<string, string>();
    for (const variable of environment.variables) {
      // A dataset value replaces the environment variable of the same name, secret or not.
      if (!used.has(variable.name) || overrides.has(variable.name)) continue;
      if (variable.isSecret && variable.secretRef) {
        secretNamesByRef.set(variable.secretRef, variable.name);
      } else if (variable.value !== null) {
        values.set(variable.name, variable.value);
      }
    }

    for (const [name, value] of overrides) if (used.has(name)) values.set(name, value);

    if (secretNamesByRef.size > 0) {
      try {
        const { values: secrets } = await this.shell.request(ShellMethod.SecretsGet, {
          refs: [...secretNamesByRef.keys()],
        });
        for (const [ref, name] of secretNamesByRef) {
          const secret = secrets[ref];
          if (typeof secret === 'string') {
            releaseSecrets.push(this.logger.trackSecret(secret));
            values.set(name, secret);
          }
        }
      } catch (error) {
        // Steps needing a secret then fail with variable_missing instead of the run crashing.
        this.logger.warn('Could not read secrets from the shell', { error });
      }
    }
    return values;
  }

  /** The current row of a batch as variable values. */
  private rowValues(batch: Batch | undefined): Map<string, string> {
    const values = new Map<string, string>();
    const row = batch?.rows[batch.index];
    batch?.columns.forEach((name, position) => values.set(name, row?.[position] ?? ''));
    return values;
  }

  /** Starts the next row of a batch once the browser is free; stops quietly if it cannot. */
  private async continueBatch(batch: Batch): Promise<void> {
    this.starting = true;
    try {
      batch.index += 1;
      await this.launch(batch.workflowId, batch.headless, batch);
    } catch (error) {
      this.logger.error('Could not start the next row of a dataset run', { error });
    } finally {
      this.starting = false;
    }
  }

  private recordStep(run: WorkflowRun, result: StepResult): void {
    const step = {
      runId: run.id,
      stepId: result.stepId,
      position: result.position,
      status: result.status,
      errorKey: result.errorKey,
      detail: result.detail ? JSON.stringify(result.detail) : null,
      screenshotPath: result.evidencePath,
      usedFallback: result.usedFallback,
    };
    this.runs.insertStep(step);
    this.notifier.notify(RpcNotification.RunStepFinished, {
      runId: run.id,
      step: {
        stepId: step.stepId,
        position: step.position,
        status: step.status,
        errorKey: step.errorKey,
        detail: result.detail,
        hasEvidence: step.screenshotPath !== null,
        usedFallback: step.usedFallback,
      },
    });
  }

  /** Screenshot of the page as it was when the step failed; best effort. */
  private async captureEvidence(run: WorkflowRun, step: Step, page: Page): Promise<string | null> {
    const relativePath = join('screenshots', run.id, `${step.id}.jpg`);
    const file = join(this.options.dataDir, relativePath);
    try {
      mkdirSync(dirname(file), { recursive: true });
      for (const quality of [60, 30]) {
        await page.screenshot({ path: file, type: 'jpeg', quality, timeout: 5000 });
        if (statSync(file).size <= MAX_EVIDENCE_BYTES) break;
      }
      return relativePath.replaceAll('\\', '/');
    } catch (error) {
      this.logger.warn('Could not capture failure evidence', { error });
      return null;
    }
  }

  private async finish(active: ActiveRun, status: RunStatus): Promise<void> {
    // Close the browser first: once a run is reported finished a new one must be able to start.
    await this.browser.close().catch(() => undefined);
    const finished: WorkflowRun = {
      ...active.run,
      status,
      finishedAt: this.clock.now(),
    };
    try {
      this.database.transaction(() => {
        this.runs.finish(finished.id, status, finished.finishedAt ?? this.clock.now());
        this.events.dispatch({ type: 'RunFinished', run: finished });
      });
      this.notifier.notify(RpcNotification.RunStateChanged, toRunSummaryResource(finished));
    } catch (error) {
      this.logger.error('Could not record the end of a run', { error, runId: finished.id });
    }
    this.current = null;
    const { batch } = active;
    if (
      batch &&
      !batch.cancelled &&
      status !== RunStatus.Cancelled &&
      batch.index + 1 < batch.rows.length
    ) {
      void this.continueBatch(batch);
    }
  }
}
