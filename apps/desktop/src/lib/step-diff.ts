import type { Step } from '@vibetesting/workflow-schema';

export interface StepDiff {
  added: number;
  removed: number;
  changed: number;
}

/** Compares two step lists by step id: what the AI added, removed or rewrote. */
export function diffSteps(before: readonly Step[], after: readonly Step[]): StepDiff {
  const previous = new Map(before.map((step) => [step.id, JSON.stringify(step)]));
  const next = new Set(after.map(({ id }) => id));
  let added = 0;
  let changed = 0;
  for (const step of after) {
    const old = previous.get(step.id);
    if (old === undefined) added += 1;
    else if (old !== JSON.stringify(step)) changed += 1;
  }
  const removed = before.filter(({ id }) => !next.has(id)).length;
  return { added, removed, changed };
}
