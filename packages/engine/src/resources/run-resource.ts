import type { RunResource, RunStepResource, RunSummaryResource } from '@vibetesting/contracts';
import type { WorkflowRun, WorkflowRunStep } from '@vibetesting/storage';

export function toRunSummaryResource(run: WorkflowRun): RunSummaryResource {
  return {
    id: run.id,
    workflowId: run.workflowId,
    version: run.version,
    status: run.status,
    batchId: run.batchId,
    datasetRow: run.datasetRow,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
  };
}

export function toRunStepResource(step: WorkflowRunStep): RunStepResource {
  return {
    stepId: step.stepId,
    position: step.position,
    status: step.status,
    errorKey: step.errorKey,
    detail: step.detail ? (JSON.parse(step.detail) as { expected: string; actual: string }) : null,
    hasEvidence: step.screenshotPath !== null,
    usedFallback: step.usedFallback,
  };
}

export function toRunResource(run: WorkflowRun, steps: WorkflowRunStep[]): RunResource {
  return { ...toRunSummaryResource(run), steps: steps.map(toRunStepResource) };
}
