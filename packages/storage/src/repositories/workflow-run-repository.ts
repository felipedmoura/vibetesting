import type { RunStatus, RunStepStatus } from '@vibetesting/contracts';
import type { Database } from '../database.ts';
import type { RunRequest, WorkflowRun, WorkflowRunStep } from '../entities.ts';

interface RunRow extends Record<string, unknown> {
  id: string;
  workflow_id: string;
  version: number;
  status: string;
  started_at: string;
  finished_at: string | null;
  batch_id: string | null;
  dataset_row: number | null;
}

interface RunStepRow extends Record<string, unknown> {
  run_id: string;
  step_id: string;
  position: number;
  status: string;
  error_key: string | null;
  detail: string | null;
  screenshot_path: string | null;
  used_fallback: number;
}

function toRun(row: RunRow): WorkflowRun {
  return {
    id: row.id,
    workflowId: row.workflow_id,
    version: row.version,
    status: row.status as RunStatus,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    batchId: row.batch_id,
    datasetRow: row.dataset_row,
  };
}

function toRunStep(row: RunStepRow): WorkflowRunStep {
  return {
    runId: row.run_id,
    stepId: row.step_id,
    position: row.position,
    status: row.status as RunStepStatus,
    errorKey: row.error_key,
    detail: row.detail,
    screenshotPath: row.screenshot_path,
    usedFallback: row.used_fallback === 1,
  };
}

interface RequestRow extends Record<string, unknown> {
  run_id: string;
  position: number;
  method: string;
  url: string;
  resource_type: string;
  status: number | null;
  duration_ms: number | null;
  failed: number;
}

export class WorkflowRunRepository {
  constructor(private readonly database: Database) {}

  findById(id: string): WorkflowRun | undefined {
    const row = this.database.get<RunRow>('SELECT * FROM workflow_runs WHERE id = :id', { id });
    return row ? toRun(row) : undefined;
  }

  /** Ids of every run, to tell stored evidence of existing runs from leftovers. */
  listIds(): string[] {
    return this.database.all<{ id: string }>('SELECT id FROM workflow_runs').map(({ id }) => id);
  }

  listByWorkflow(workflowId: string): WorkflowRun[] {
    return this.database
      .all<RunRow>(
        'SELECT * FROM workflow_runs WHERE workflow_id = :workflowId ORDER BY started_at DESC, id ASC',
        { workflowId },
      )
      .map(toRun);
  }

  insert(run: WorkflowRun): void {
    this.database.run(
      `INSERT INTO workflow_runs (id, workflow_id, version, status, started_at, finished_at, batch_id, dataset_row)
       VALUES (:id, :workflowId, :version, :status, :startedAt, :finishedAt, :batchId, :datasetRow)`,
      { ...run },
    );
  }

  finish(id: string, status: RunStatus, finishedAt: string): void {
    this.database.run(
      'UPDATE workflow_runs SET status = :status, finished_at = :finishedAt WHERE id = :id',
      { id, status, finishedAt },
    );
  }

  insertStep(step: WorkflowRunStep): void {
    this.database.run(
      `INSERT INTO workflow_run_steps (run_id, step_id, position, status, error_key, detail, screenshot_path, used_fallback)
       VALUES (:runId, :stepId, :position, :status, :errorKey, :detail, :screenshotPath, :usedFallback)`,
      { ...step, usedFallback: step.usedFallback ? 1 : 0 },
    );
  }

  /** Stores the requests of a run in order, and how many more were left out. */
  insertRequests(requests: readonly RunRequest[], dropped: number): void {
    for (const request of requests) {
      this.database.run(
        `INSERT INTO run_requests (run_id, position, method, url, resource_type, status, duration_ms, failed)
         VALUES (:runId, :position, :method, :url, :resourceType, :status, :durationMs, :failed)`,
        { ...request, failed: request.failed ? 1 : 0 },
      );
    }
    const [first] = requests;
    if (first) {
      this.database.run('UPDATE workflow_runs SET dropped_requests = :dropped WHERE id = :runId', {
        runId: first.runId,
        dropped,
      });
    }
  }

  listRequests(runId: string): { requests: RunRequest[]; dropped: number } {
    const requests = this.database
      .all<RequestRow>('SELECT * FROM run_requests WHERE run_id = :runId ORDER BY position ASC', {
        runId,
      })
      .map((row) => ({
        runId: row.run_id,
        position: row.position,
        method: row.method,
        url: row.url,
        resourceType: row.resource_type,
        status: row.status,
        durationMs: row.duration_ms,
        failed: row.failed === 1,
      }));
    const dropped =
      this.database.get<{ dropped_requests: number }>(
        'SELECT dropped_requests FROM workflow_runs WHERE id = :runId',
        { runId },
      )?.dropped_requests ?? 0;
    return { requests, dropped };
  }

  listSteps(runId: string): WorkflowRunStep[] {
    return this.database
      .all<RunStepRow>(
        'SELECT * FROM workflow_run_steps WHERE run_id = :runId ORDER BY position ASC',
        { runId },
      )
      .map(toRunStep);
  }
}
