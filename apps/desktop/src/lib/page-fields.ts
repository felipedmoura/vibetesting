import { PageFieldKind, type PageFieldResource } from '@vibetesting/contracts';
import {
  StepType,
  variableNameSchema,
  type Locator,
  type LocatorCandidate,
  type Step,
} from '@vibetesting/workflow-schema';
import { insertStepsAfter, replaceStep } from './step-editing.ts';

/** A step of the workflow that already handles a control of the page. */
export interface CoveringStep {
  id: string;
  /** 1-based position in the workflow, for display. */
  position: number;
  /** `text`/`variable`: a fill step typing literal text or a variable; `other`: select or check. */
  kind: 'text' | 'variable' | 'other';
  text?: string;
  variableName?: string;
}

/** What the user decided for one control found on a page. */
export interface FieldChoice {
  field: PageFieldResource;
  include: boolean;
  /** Variable that supplies the typed text (text-like fields). */
  variableName: string;
  /** Value of that variable; empty keeps the value an existing variable already has. */
  value: string;
  secret: boolean;
  /** Chosen option text of a `select`. */
  option: string;
  /** Wanted state of a checkbox or radio. */
  checked: boolean;
  /** The recorded step that already acts on this control, if any. */
  covered: CoveringStep | undefined;
}

/** Fields whose content is typed text, and so can be fed by a variable. */
export function isTextLike(kind: PageFieldKind): boolean {
  return (
    kind !== PageFieldKind.Select && kind !== PageFieldKind.Checkbox && kind !== PageFieldKind.Radio
  );
}

const keyOf = (candidate: LocatorCandidate) =>
  `${candidate.strategy}|${candidate.value}|${candidate.name ?? ''}`;

const candidateKeys = (locator: Locator): Set<string> => {
  const { fallbacks, ...preferred } = locator;
  return new Set([preferred, ...fallbacks].map(keyOf));
};

/**
 * The step among `section` that acts on `field`: its target shares at least one
 * way of finding the control (the recorder and the inspector build candidates
 * the same way, so a recorded field matches).
 */
export function coveringStep(
  field: PageFieldResource,
  section: readonly { step: Step; position: number }[],
): CoveringStep | undefined {
  if (!field.locator) return undefined;
  const wanted = candidateKeys(field.locator);

  for (const { step, position } of section) {
    if (
      step.type !== StepType.Fill &&
      step.type !== StepType.Select &&
      step.type !== StepType.Check
    ) {
      continue;
    }
    if (![...candidateKeys(step.target)].some((key) => wanted.has(key))) continue;
    if (step.type !== StepType.Fill) return { id: step.id, position, kind: 'other' };
    return step.value.kind === 'text'
      ? { id: step.id, position, kind: 'text', text: step.value.text }
      : { id: step.id, position, kind: 'variable', variableName: step.value.name };
  }
  return undefined;
}

/** A first guess for every control. */
export function initialChoice(
  field: PageFieldResource,
  inForm: boolean,
  existingValue: (name: string) => string | undefined,
  covered?: CoveringStep,
): FieldChoice {
  const variableName =
    covered?.kind === 'variable' && covered.variableName
      ? covered.variableName
      : field.suggestedName;
  return {
    field,
    // Loose controls (a site search box...) are rarely part of the flow; recorded controls
    // are included so their literal text can become a variable.
    include:
      field.locator !== null && covered?.kind !== 'other' && (inForm || covered !== undefined),
    variableName,
    value: covered?.kind === 'text' ? (covered.text ?? '') : (existingValue(variableName) ?? ''),
    secret: field.kind === PageFieldKind.Password,
    option: field.options[0] ?? '',
    checked: true,
    covered,
  };
}

/** The step a choice stands for; undefined when it cannot be turned into one. */
export function stepForChoice(choice: FieldChoice, id: string): Step | undefined {
  const { field } = choice;
  if (!choice.include || !field.locator) return undefined;
  const base = { id, enabled: true } as const;

  if (isTextLike(field.kind)) {
    return {
      ...base,
      type: StepType.Fill,
      target: field.locator,
      value: { kind: 'variable', name: choice.variableName },
    };
  }
  if (field.kind === PageFieldKind.Select) {
    return {
      ...base,
      type: StepType.Select,
      target: field.locator,
      option: { by: 'label', value: choice.option },
    };
  }
  return { ...base, type: StepType.Check, target: field.locator, checked: choice.checked };
}

/**
 * The workflow after applying the choices: controls that a recorded step already
 * handles get their step pointed at the variable (nothing is duplicated), the
 * others become new steps right after the page's navigate step.
 */
export function applyChoices(
  steps: readonly Step[],
  navigateIndex: number,
  choices: readonly FieldChoice[],
  newId: () => string,
): Step[] {
  let next = [...steps];
  const added: Step[] = [];

  for (const choice of choices) {
    if (!choice.include || !choice.field.locator) continue;
    if (choice.covered) {
      const existing = next.find(({ id }) => id === choice.covered?.id);
      if (existing?.type === StepType.Fill && isTextLike(choice.field.kind)) {
        next = replaceStep(next, {
          ...existing,
          value: { kind: 'variable', name: choice.variableName },
        });
      }
      continue;
    }
    const step = stepForChoice(choice, newId());
    if (step) added.push(step);
  }
  return insertStepsAfter(next, navigateIndex, added);
}

export type ChoiceProblem = 'invalid_name' | 'missing_value' | 'missing_option';

/**
 * Why a choice cannot be applied yet, or undefined when it is fine.
 * `exists` says whether the environment already has a variable with that name
 * (then an empty value just keeps what it holds). Two controls may share a variable.
 */
export function problemWith(
  choice: FieldChoice,
  exists: (name: string) => boolean,
): ChoiceProblem | undefined {
  if (!choice.include || !choice.field.locator) return undefined;
  if (!isTextLike(choice.field.kind)) {
    return choice.field.kind === PageFieldKind.Select && choice.option === ''
      ? 'missing_option'
      : undefined;
  }
  if (!variableNameSchema.safeParse(choice.variableName).success) return 'invalid_name';
  if (choice.value === '' && !exists(choice.variableName)) return 'missing_value';
  return undefined;
}

/** The steps after `index` up to the next navigate step: what happens on that page. */
export function pageSection(
  steps: readonly Step[],
  index: number,
): { step: Step; position: number }[] {
  const section: { step: Step; position: number }[] = [];
  for (let i = index + 1; i < steps.length; i += 1) {
    const step = steps[i];
    if (!step || step.type === StepType.Navigate) break;
    section.push({ step, position: i + 1 });
  }
  return section;
}
