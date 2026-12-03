import { z } from 'zod';
import { stepSchema, type Step } from '@vibetesting/workflow-schema';

export const MAX_DRAFT_STEPS = 100;

/** What the model must answer with. Step ids are optional: new steps get one afterwards. */
const replySchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  steps: z.array(z.unknown()).max(MAX_DRAFT_STEPS),
  notes: z.array(z.string().max(400)).max(20).default([]),
  needsInput: z.array(z.string().max(400)).max(10).default([]),
});

export interface Draft {
  name: string;
  steps: Step[];
  /** Assumptions the model made, shown to the user. */
  notes: string[];
  /** Questions the model could not resolve by itself. */
  needsInput: string[];
}

export type DraftIssue = { path: string; message: string };

export type ParseDraftResult =
  { success: true; draft: Draft } | { success: false; issues: DraftIssue[] };

/** Pulls the JSON object out of a reply that may be wrapped in a code fence or prose. */
export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1];
  const candidate = (fenced ?? text).trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) throw new SyntaxError('No JSON object in the reply');
  return JSON.parse(candidate.slice(start, end + 1));
}

/**
 * Validates a model reply against the DSL. Steps without an id get one from `newId`; ids the model
 * reuses must belong to `knownIds` (steps of the draft being edited), otherwise they are replaced,
 * so a made-up id can never collide with or overwrite another step.
 */
export function parseDraft(
  text: string,
  newId: () => string,
  knownIds: ReadonlySet<string> = new Set(),
): ParseDraftResult {
  let raw: unknown;
  try {
    raw = extractJson(text);
  } catch {
    return { success: false, issues: [{ path: '', message: 'The reply is not valid JSON.' }] };
  }
  const reply = replySchema.safeParse(raw);
  if (!reply.success) return { success: false, issues: issuesOf(reply.error, '') };

  const seen = new Set<string>();
  const withIds = reply.data.steps.map((step) => {
    if (typeof step !== 'object' || step === null || Array.isArray(step)) return step;
    const id = (step as { id?: unknown }).id;
    const keep = typeof id === 'string' && knownIds.has(id) && !seen.has(id);
    const chosen = keep ? id : newId();
    seen.add(chosen);
    return { ...step, id: chosen };
  });

  const steps = z.array(stepSchema).safeParse(withIds);
  if (!steps.success) return { success: false, issues: issuesOf(steps.error, 'steps') };
  return {
    success: true,
    draft: {
      name: reply.data.name,
      steps: steps.data,
      notes: reply.data.notes,
      needsInput: reply.data.needsInput,
    },
  };
}

function issuesOf(error: z.ZodError, prefix: string): DraftIssue[] {
  return error.issues.slice(0, 8).map((issue) => ({
    path: [prefix, ...issue.path].filter((part) => part !== '').join('.'),
    message: issue.message,
  }));
}
