import { RunStatus, RunStepStatus, type RunResource } from '@vibetesting/contracts';
import type { Database } from '@vibetesting/storage';
import type { Engine } from '../engine.ts';
import type { ShellClient } from '../rpc/shell-client.ts';
import { ShellMethod } from '@vibetesting/contracts';

export const ExitCode = { Passed: 0, Failed: 1, Usage: 2 } as const;

export interface RunWorkflowsOptions {
  /** Project name or id; optional when there is only one project. */
  project?: string;
  /** Workflow names or ids; empty = every workflow of the project. */
  workflows: string[];
  /** Run once per dataset row instead of a single time. */
  dataset: boolean;
  headless: boolean;
  /** Longest wait for one run to finish. */
  runTimeoutMs?: number;
}

const POLL_MS = 250;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Name of the process environment variable that holds a secret variable's value. */
export const secretEnvironmentName = (variableName: string) => `VIBETESTING_SECRET_${variableName}`;

/**
 * Secrets live in the desktop keychain, which a terminal run cannot reach. Here a secret
 * variable `NAME` is read from the process environment variable `VIBETESTING_SECRET_NAME`
 * (a CI secret, for example); one that is not set is reported as missing by the step using it.
 */
export function environmentSecrets(
  database: Database,
  environment: NodeJS.ProcessEnv = process.env,
): ShellClient {
  return {
    request: (method, params) => {
      if (method !== ShellMethod.SecretsGet) return Promise.reject(new Error('Unsupported'));
      const { refs } = params as { refs: string[] };
      const values: Record<string, string | null> = {};
      for (const ref of refs) {
        const row = database.get<{ name: string }>(
          'SELECT name FROM environment_variables WHERE secret_ref = :ref',
          { ref },
        );
        values[ref] = (row && environment[secretEnvironmentName(row.name)]) ?? null;
      }
      return Promise.resolve({ values }) as never;
    },
  };
}

/** Runs workflows one after another and prints a line per run. Returns the process exit code. */
export async function runWorkflows(
  engine: Engine,
  options: RunWorkflowsOptions,
  print: (line: string) => void,
): Promise<number> {
  const { projects, workflows, runs } = engine.services;

  const all = projects.list().map(({ project }) => project);
  const project = options.project
    ? all.find(({ id, name }) => id === options.project || name === options.project)
    : all.length === 1
      ? all[0]
      : undefined;
  if (!project) {
    print(
      options.project
        ? `Project not found: ${options.project}`
        : `Choose a project with --project. Available: ${all.map(({ name }) => name).join(', ') || '(none)'}`,
    );
    return ExitCode.Usage;
  }

  const available = workflows.listByProject(project.id);
  const selected =
    options.workflows.length === 0
      ? available.filter(({ record }) => record.archivedAt === null)
      : options.workflows.map(
          (wanted) =>
            available.find(({ record }) => record.id === wanted || record.name === wanted) ??
            wanted,
        );
  const missing = selected.filter((item): item is string => typeof item === 'string');
  if (missing.length > 0) {
    print(`Workflow not found in ${project.name}: ${missing.join(', ')}`);
    return ExitCode.Usage;
  }
  if (selected.length === 0) {
    print(`${project.name} has no workflows.`);
    return ExitCode.Usage;
  }

  let failed = false;
  for (const item of selected) {
    if (typeof item === 'string') continue;
    const { record } = item;
    let first: RunResource;
    try {
      first = await runs.start(record.id, options.headless, options.dataset);
    } catch (error) {
      print(
        `ERROR  ${record.name}: ${(error as { key?: string }).key ?? (error as Error).message}`,
      );
      failed = true;
      continue;
    }

    const timeout = options.runTimeoutMs ?? 10 * 60_000;
    const finished = await waitForBatch(runs, record.id, first, timeout);
    for (const run of finished) {
      const row = run.datasetRow === null ? '' : ` [row ${run.datasetRow}]`;
      print(`${run.status.toUpperCase().padEnd(9)}${record.name}${row}`);
      if (run.status !== RunStatus.Passed) failed = true;
      item.workflow.steps.forEach((step, position) => {
        const result = run.steps.find(({ stepId }) => stepId === step.id);
        if (result?.status !== RunStepStatus.Failed) return;
        const detail = result.detail
          ? ` (expected ${result.detail.expected}, got ${result.detail.actual})`
          : '';
        print(
          `          step ${position + 1} (${step.type}): ${result.errorKey ?? 'failed'}${detail}`,
        );
      });
    }
    if (finished.length === 0) failed = true;
  }
  return failed ? ExitCode.Failed : ExitCode.Passed;
}

/** Waits for a run and, for a dataset batch, for the rows that follow it. */
async function waitForBatch(
  runs: Engine['services']['runs'],
  workflowId: string,
  first: RunResource,
  timeoutMs: number,
): Promise<RunResource[]> {
  const deadline = Date.now() + timeoutMs;
  const inBatch = () =>
    runs
      .list(workflowId)
      .filter((run) =>
        first.batchId === null ? run.id === first.id : run.batchId === first.batchId,
      )
      .sort((a, b) => (a.datasetRow ?? 0) - (b.datasetRow ?? 0));

  // The next row starts right after the previous one ends; allow a short gap before giving up.
  let idleSince: number | undefined;
  while (Date.now() < deadline) {
    const current = inBatch();
    const running = current.some(({ status }) => status === RunStatus.Running);
    const cancelled = current.some(({ status }) => status === RunStatus.Cancelled);
    if (!running) {
      if (first.batchId === null || cancelled) break;
      idleSince ??= Date.now();
      if (Date.now() - idleSince > 3000) break;
    } else {
      idleSince = undefined;
    }
    await sleep(POLL_MS);
  }
  if (Date.now() >= deadline) await runs.cancel(first.id).catch(() => undefined);
  return inBatch().map((run) => runs.get(run.id));
}
