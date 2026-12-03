import { z } from 'zod';
import type { RunStatus, RunStepStatus } from '../enums/run-status.ts';
import { idSchema } from './common.ts';

export const listRunsDataSchema = z.strictObject({ workflowId: idSchema });

export const startRunDataSchema = z.strictObject({
  workflowId: idSchema,
  /** Runs show the browser by default so the user can watch; headless is opt-in. */
  headless: z.boolean().default(false),
  /** Run once per row of the workflow's dataset instead of a single time. */
  useDataset: z.boolean().default(false),
});

export const runEvidenceDataSchema = z.strictObject({ runId: idSchema, stepId: idSchema });

export type ListRunsData = z.infer<typeof listRunsDataSchema>;
export type StartRunData = z.infer<typeof startRunDataSchema>;
export type RunEvidenceData = z.infer<typeof runEvidenceDataSchema>;

/** One network request of a run (no headers or bodies; credentials in the address are hidden). */
export interface RunRequestResource {
  method: string;
  url: string;
  resourceType: string;
  status: number | null;
  durationMs: number | null;
  /** The request errored or answered with status 400 or above. */
  failed: boolean;
}

export interface RunRequestsResource {
  requests: RunRequestResource[];
  /** Requests left out because the per-run limit was reached. */
  dropped: number;
}

export interface RunStepDetailResource {
  expected: string;
  actual: string;
}

export interface RunStepResource {
  stepId: string;
  position: number;
  status: RunStepStatus;
  /** Translation key (`errors.run.*`) when the step failed. */
  errorKey: string | null;
  /** What an assertion expected and what it found; null for other failures. */
  detail: RunStepDetailResource | null;
  /** A failure screenshot can be fetched with `runs.evidence`. */
  hasEvidence: boolean;
  /** The preferred locator did not match; a fallback did. The workflow may need a refresh. */
  usedFallback: boolean;
}

export interface RunSummaryResource {
  id: string;
  workflowId: string;
  /** Workflow version that was executed. */
  version: number;
  status: RunStatus;
  /** Shared by the runs started for the rows of one dataset; null for an ordinary run. */
  batchId: string | null;
  /** 1-based dataset row this run used; null for an ordinary run. */
  datasetRow: number | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface RunResource extends RunSummaryResource {
  steps: RunStepResource[];
}

export interface RunEvidenceResource {
  mimeType: 'image/jpeg';
  dataBase64: string;
}

export interface RunStepFinishedResource {
  runId: string;
  step: RunStepResource;
}
