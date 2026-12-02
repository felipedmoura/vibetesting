import { PageFieldKind, type PageFieldResource } from '@vibetesting/contracts';
import { StepType, variableNameSchema, type Step } from '@vibetesting/workflow-schema';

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
}

/** Fields whose content is typed text, and so can be fed by a variable. */
export function isTextLike(kind: PageFieldKind): boolean {
  return (
    kind !== PageFieldKind.Select && kind !== PageFieldKind.Checkbox && kind !== PageFieldKind.Radio
  );
}

/** A first guess for every control: passwords are secrets, everything is included if findable. */
export function initialChoice(
  field: PageFieldResource,
  existingValue: (name: string) => string | undefined,
): FieldChoice {
  return {
    field,
    include: field.locator !== null,
    variableName: field.suggestedName,
    value: existingValue(field.suggestedName) ?? '',
    secret: field.kind === PageFieldKind.Password,
    option: field.options[0] ?? '',
    checked: true,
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
