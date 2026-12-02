import { z } from 'zod';
import { stepSchema } from './step.ts';
import { WorkflowValidationKey as Key } from './validation.ts';

/** Current DSL version. Bump with a migration in `migrateWorkflow` when the shape changes. */
export const WORKFLOW_SCHEMA_VERSION = 1;

export const workflowSchema = z
  .strictObject({
    schemaVersion: z.literal(WORKFLOW_SCHEMA_VERSION),
    id: z.uuid(Key.InvalidId),
    name: z.string(Key.Required).trim().min(1, Key.Required).max(120, Key.TooLong),
    environmentId: z.uuid(Key.InvalidId),
    steps: z.array(stepSchema).max(500, Key.TooMany),
  })
  .refine(
    (workflow) => new Set(workflow.steps.map(({ id }) => id)).size === workflow.steps.length,
    { message: Key.DuplicateStepId, path: ['steps'] },
  );

export type Workflow = z.infer<typeof workflowSchema>;

export type ParseWorkflowResult =
  | { success: true; workflow: Workflow }
  | { success: false; issues: { path: string; key: string }[] };

/**
 * Upgrades stored documents to the current version before validation. Version 1 is
 * the only one so far; unknown future versions are reported, never guessed.
 */
export function migrateWorkflow(raw: unknown): unknown {
  return raw;
}

/** Parses untrusted JSON (stored, imported or AI generated) into a workflow. */
export function parseWorkflow(raw: unknown): ParseWorkflowResult {
  const version = (raw as { schemaVersion?: unknown } | null)?.schemaVersion;
  if (typeof version === 'number' && version > WORKFLOW_SCHEMA_VERSION) {
    return { success: false, issues: [{ path: 'schemaVersion', key: Key.UnsupportedVersion }] };
  }
  const result = workflowSchema.safeParse(migrateWorkflow(raw));
  if (result.success) return { success: true, workflow: result.data };
  return {
    success: false,
    issues: result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      key: issue.message.startsWith('validation.') ? issue.message : Key.Invalid,
    })),
  };
}
