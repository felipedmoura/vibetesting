import { z } from 'zod';
import { stepSchema, type Workflow } from '@vibetesting/workflow-schema';
import { idSchema, nameSchema } from './common.ts';

const stepsSchema = z.array(stepSchema).max(500, 'validation.too_many');

export const listWorkflowsDataSchema = z.strictObject({ projectId: idSchema });

export const createWorkflowDataSchema = z.strictObject({
  environmentId: idSchema,
  name: nameSchema,
  steps: stepsSchema.default([]),
});

/** Partial update: absent = unchanged. A changed `steps` list saves a new version. */
export const updateWorkflowDataSchema = z.strictObject({
  id: idSchema,
  name: nameSchema.optional(),
  steps: stepsSchema.optional(),
});

export type ListWorkflowsData = z.infer<typeof listWorkflowsDataSchema>;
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
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowResource extends WorkflowSummaryResource {
  /** Latest version of the document; `name` and `environmentId` mirror the record. */
  workflow: Workflow;
}
