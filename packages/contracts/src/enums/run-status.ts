/** Lifecycle of a workflow run. */
export const RunStatus = {
  Running: 'running',
  Passed: 'passed',
  Failed: 'failed',
  Cancelled: 'cancelled',
} as const;

export type RunStatus = (typeof RunStatus)[keyof typeof RunStatus];

export const runStatuses = Object.values(RunStatus) as [RunStatus, ...RunStatus[]];

export function runStatusLabel(status: RunStatus): string {
  return `runs.status.${status}`;
}

/** Outcome of one step inside a run. */
export const RunStepStatus = {
  Passed: 'passed',
  Failed: 'failed',
  Skipped: 'skipped',
} as const;

export type RunStepStatus = (typeof RunStepStatus)[keyof typeof RunStepStatus];

export const runStepStatuses = Object.values(RunStepStatus) as [RunStepStatus, ...RunStepStatus[]];

export function runStepStatusLabel(status: RunStepStatus): string {
  return `runs.step_status.${status}`;
}
