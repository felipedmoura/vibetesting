import { StepType, locatorCandidates, type Locator, type Step } from '@vibetesting/workflow-schema';
import type { DraftContext } from './context.ts';
import type { Draft, DraftIssue } from './draft.ts';

export const DraftWarningKey = {
  /** A form control the model targeted does not match anything read from the pages. */
  LocatorUnverified: 'ai.warning.locator_unverified',
} as const;

export type DraftWarningKey = (typeof DraftWarningKey)[keyof typeof DraftWarningKey];

export interface DraftWarning {
  stepId: string;
  key: DraftWarningKey;
}

export interface DraftReview {
  /** Problems the model must fix; they trigger a repair round. */
  issues: DraftIssue[];
  /** Doubts the user should look at; the draft stays usable. */
  warnings: DraftWarning[];
}

/**
 * Checks a schema-valid draft against what this environment actually has. Unknown variables are
 * errors (the run would fail); locators that match no page reading are only warnings, because the
 * model may know a page that has not been read.
 */
export function reviewDraft(draft: Draft, context: DraftContext): DraftReview {
  const variables = new Set(context.variables.map(({ name }) => name));
  const known = knownLocators(context);
  const issues: DraftIssue[] = [];
  const warnings: DraftWarning[] = [];

  draft.steps.forEach((step, index) => {
    if (step.type === StepType.Fill && step.value.kind === 'variable') {
      if (!variables.has(step.value.name)) {
        issues.push({
          path: `steps.${index}.value.name`,
          message: `Variable ${step.value.name} does not exist; use one of the listed variables or ask in needsInput.`,
        });
      }
    }
    if (known.size > 0 && targetsFormControl(step) && !isKnown(step.target, known)) {
      warnings.push({ stepId: step.id, key: DraftWarningKey.LocatorUnverified });
    }
  });
  return { issues, warnings };
}

function targetsFormControl(
  step: Step,
): step is Extract<Step, { type: 'fill' | 'select' | 'check' }> {
  return (
    step.type === StepType.Fill || step.type === StepType.Select || step.type === StepType.Check
  );
}

type Candidate = { strategy: string; value: string; name?: string | undefined };

function candidateKey({ strategy, value, name }: Candidate): string {
  return `${strategy}|${value}|${name ?? ''}`;
}

/** A locator is known when any of its candidates equals one the page reading verified. */
function isKnown(locator: Locator, known: ReadonlySet<string>): boolean {
  return locatorCandidates(locator).some((candidate) => known.has(candidateKey(candidate)));
}

function knownLocators(context: DraftContext): Set<string> {
  const keys = new Set<string>();
  for (const page of context.pages) {
    for (const field of page.fields) {
      if (field.locator) {
        for (const candidate of locatorCandidates(field.locator)) keys.add(candidateKey(candidate));
      }
    }
  }
  return keys;
}
