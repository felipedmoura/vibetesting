import { z } from 'zod';
import { stepSchema, type Workflow } from '@vibetesting/workflow-schema';
import { idSchema, nameSchema } from './common.ts';

const stepsSchema = z.array(stepSchema).max(500, 'validation.too_many');

export const listWorkflowsDataSchema = z.strictObject({ projectId: idSchema });

export const createWorkflowDataSchema = z.strictObject({
  environmentId: idSchema,
  name: nameSchema,
  steps: stepsSchema.default([]),
  /** Recording whose per-step screenshots go with the new workflow. */
  recordingId: idSchema.optional(),
});

/** Partial update: absent = unchanged. A changed `steps` list saves a new version. */
export const updateWorkflowDataSchema = z.strictObject({
  id: idSchema,
  name: nameSchema.optional(),
  steps: stepsSchema.optional(),
  /** Moves the recording; null = the root of the project. */
  folderId: idSchema.nullable().optional(),
});

export type ListWorkflowsData = z.infer<typeof listWorkflowsDataSchema>;
export const workflowStepShotDataSchema = z.strictObject({
  workflowId: idSchema,
  stepId: idSchema,
});

export type WorkflowStepShotData = z.infer<typeof workflowStepShotDataSchema>;

/** A screenshot of the page after a step, as taken while recording. */
export interface StepShotResource {
  mimeType: 'image/jpeg';
  dataBase64: string;
}

export type CreateWorkflowData = z.infer<typeof createWorkflowDataSchema>;
export type UpdateWorkflowData = z.infer<typeof updateWorkflowDataSchema>;

export interface WorkflowSummaryResource {
  id: string;
  projectId: string;
  environmentId: string;
  name: string;
  /** Number of the latest saved version (starts at 1). */
  latestVersion: number;
  stepCount: number;
  folderId: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowResource extends WorkflowSummaryResource {
  /** Latest version of the document; `name` and `environmentId` mirror the record. */
  workflow: Workflow;
  /** Ids of the steps that have a recorded screenshot. */
  stepShots: string[];
}
