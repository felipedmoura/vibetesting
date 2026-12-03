import {
  StepType,
  locatorCandidateSchema,
  locatorCandidates,
  locatorFrom,
  stepVariableNames,
  type Locator,
  type LocatorCandidate,
  type Step,
} from '@vibetesting/workflow-schema';

/** Pure helpers behind the step editor; they never mutate their input. */

/** Moves a step by `delta` positions, staying inside the list. */
export function moveStep(steps: readonly Step[], index: number, delta: -1 | 1): Step[] {
  const target = index + delta;
  if (index < 0 || index >= steps.length || target < 0 || target >= steps.length) {
    return [...steps];
  }
  const next = [...steps];
  const moved = next[index];
  if (!moved) return next;
  next.splice(index, 1);
  next.splice(target, 0, moved);
  return next;
}

/** Moves the step at `from` so it ends up at position `to` (drag and drop). */
export function moveStepTo(steps: readonly Step[], from: number, to: number): Step[] {
  if (from === to || from < 0 || to < 0 || from >= steps.length || to >= steps.length) {
    return [...steps];
  }
  const next = [...steps];
  const [moved] = next.splice(from, 1);
  if (moved) next.splice(to, 0, moved);
  return next;
}

export function removeStep(steps: readonly Step[], id: string): Step[] {
  return steps.filter((step) => step.id !== id);
}

export function replaceStep(steps: readonly Step[], replacement: Step): Step[] {
  return steps.map((step) => (step.id === replacement.id ? replacement : step));
}

/** Inserts `step` right after position `index` (-1 = at the start). */
export function insertStepAfter(steps: readonly Step[], index: number, step: Step): Step[] {
  const next = [...steps];
  next.splice(index + 1, 0, step);
  return next;
}

/** Inserts several steps, in order, right after position `index`. */
export function insertStepsAfter(
  steps: readonly Step[],
  index: number,
  added: readonly Step[],
): Step[] {
  const next = [...steps];
  next.splice(index + 1, 0, ...added);
  return next;
}

/** The preferred locator followed by its backups: what the user can choose among. */
export const candidatesOf = locatorCandidates;

/**
 * Makes candidate `index` the preferred locator. The previous preferred one
 * becomes a backup, so nothing the recorder verified is lost.
 */
export function preferCandidate(locator: Locator, index: number): Locator {
  const all = candidatesOf(locator);
  const chosen = all[index];
  if (!chosen || index === 0) return locator;
  return locatorFrom(locator, [chosen, ...all.filter((_, position) => position !== index)]);
}

/**
 * Puts a locator the user wrote first. The previous ones stay as backups, as many
 * as the schema allows (the oldest backups are dropped first).
 */
export function withCustomLocator(locator: Locator, custom: LocatorCandidate): Locator {
  const rest = candidatesOf(locator).filter((candidate) => !sameCandidate(candidate, custom));
  return locatorFrom(locator, [custom, ...rest]);
}

const sameCandidate = (a: LocatorCandidate, b: LocatorCandidate) =>
  a.strategy === b.strategy && a.value === b.value && (a.name ?? '') === (b.name ?? '');

/** Why a hand-written locator cannot be used yet, or undefined when it is fine. */
export function customLocatorProblem(candidate: LocatorCandidate): 'value' | undefined {
  return locatorCandidateSchema.safeParse(candidate).success ? undefined : 'value';
}

export type LocatorSlot = 'target' | 'source';

/** Every locator a step holds, with the slot it lives in. */
export function locatorSlots(step: Step): { slot: LocatorSlot; locator: Locator }[] {
  switch (step.type) {
    case StepType.Click:
    case StepType.Fill:
    case StepType.Select:
    case StepType.Check:
    case StepType.Hover:
    case StepType.Upload:
      return [{ slot: 'target', locator: step.target }];
    case StepType.Press:
      return step.target ? [{ slot: 'target', locator: step.target }] : [];
    case StepType.Drag:
      return [
        { slot: 'source', locator: step.source },
        { slot: 'target', locator: step.target },
      ];
    case StepType.WaitFor:
      return 'target' in step.condition ? [{ slot: 'target', locator: step.condition.target }] : [];
    case StepType.Assert:
      return 'target' in step.check ? [{ slot: 'target', locator: step.check.target }] : [];
    case StepType.Navigate:
    case StepType.SwitchTab:
      return [];
  }
}

export function withLocator(step: Step, slot: LocatorSlot, locator: Locator): Step {
  if (step.type === StepType.Drag) {
    return slot === 'source' ? { ...step, source: locator } : { ...step, target: locator };
  }
  if (step.type === StepType.WaitFor) {
    return 'target' in step.condition
      ? { ...step, condition: { ...step.condition, target: locator } }
      : step;
  }
  if (step.type === StepType.Assert) {
    return 'target' in step.check
      ? ({ ...step, check: { ...step.check, target: locator } } as Step)
      : step;
  }
  return 'target' in step ? ({ ...step, target: locator } as Step) : step;
}

export type WaitKind = 'delay' | 'url' | 'visible';

/** A fresh wait step. `visible` reuses the locator of the step it follows. */
export function newWaitStep(kind: WaitKind, after: Step | undefined, id: string): Step | undefined {
  const base = { id, enabled: true, type: StepType.WaitFor } as const;
  switch (kind) {
    case 'delay':
      return { ...base, condition: { kind: 'delay', ms: 1000 } };
    case 'url':
      return { ...base, condition: { kind: 'url', contains: '/' } };
    case 'visible': {
      const locator = after ? locatorSlots(after).at(-1)?.locator : undefined;
      return locator ? { ...base, condition: { kind: 'visible', target: locator } } : undefined;
    }
  }
}

export type AssertKind =
  'visible' | 'hidden' | 'text' | 'count' | 'url' | 'title' | 'noFailedRequests';

/** A fresh assertion. Kinds about an element reuse the locator of the step they follow. */
export function newAssertStep(
  kind: AssertKind,
  after: Step | undefined,
  id: string,
): Step | undefined {
  const base = { id, enabled: true, type: StepType.Assert } as const;
  if (kind === 'url') return { ...base, check: { kind: 'url', contains: '/' } };
  if (kind === 'noFailedRequests') return { ...base, check: { kind: 'noFailedRequests' } };
  if (kind === 'title') return { ...base, check: { kind: 'title', contains: 'Title' } };
  const target = after ? locatorSlots(after).at(-1)?.locator : undefined;
  if (!target) return undefined;
  switch (kind) {
    case 'visible':
      return { ...base, check: { kind: 'visible', target } };
    case 'hidden':
      return { ...base, check: { kind: 'hidden', target } };
    case 'text':
      return {
        ...base,
        check: { kind: 'text', target, match: 'contains', expected: { kind: 'text', text: '' } },
      };
    case 'count':
      return { ...base, check: { kind: 'count', target, comparison: 'atLeast', n: 1 } };
  }
}

export interface VariableCandidate {
  name: string;
  isSecret: boolean;
  /** Null for secrets: their values never reach the UI. */
  value: string | null;
}

/** Makes a fill step type the value of a variable instead of literal text. */
export function applyVariable(step: Step, name: string): Step {
  return step.type === StepType.Fill ? { ...step, value: { kind: 'variable', name } } : step;
}

export interface VariableSuggestion {
  stepId: string;
  name: string;
  text: string;
}

/**
 * Typed text that equals the value of a plain variable of the environment: the
 * user most likely meant the variable (e.g. the e-mail of the test account).
 * Secrets cannot be compared, and empty text is never suggested.
 */
export function suggestVariables(
  steps: readonly Step[],
  variables: readonly VariableCandidate[],
): VariableSuggestion[] {
  const suggestions: VariableSuggestion[] = [];
  for (const step of steps) {
    if (step.type !== StepType.Fill || step.value.kind !== 'text' || step.value.text === '') {
      continue;
    }
    const { text } = step.value;
    const match = variables.find((variable) => !variable.isSecret && variable.value === text);
    if (match) suggestions.push({ stepId: step.id, name: match.name, text });
  }
  return suggestions;
}

/** Variables the steps use that the environment does not have yet, each listed once. */
export function missingVariables(
  steps: readonly Step[],
  variables: readonly { name: string }[],
): string[] {
  const known = new Set(variables.map(({ name }) => name));
  const missing = new Set<string>();
  for (const step of steps) {
    if (!step.enabled) continue;
    for (const name of stepVariableNames(step)) {
      if (!known.has(name)) missing.add(name);
    }
  }
  return [...missing];
}
