import { z } from 'zod';
import { locatorSchema } from './locator.ts';
import { WorkflowValidationKey as Key } from './validation.ts';

export const StepType = {
  Navigate: 'navigate',
  Click: 'click',
  Fill: 'fill',
  Select: 'select',
  Check: 'check',
  Press: 'press',
  Hover: 'hover',
  Upload: 'upload',
  Drag: 'drag',
  WaitFor: 'waitFor',
  SwitchTab: 'switchTab',
  Assert: 'assert',
} as const;

export type StepType = (typeof StepType)[keyof typeof StepType];

export const variableNameSchema = z
  .string(Key.Required)
  .regex(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/, Key.InvalidVariableName);

/**
 * Text typed into a field. A secret never appears as `text`: it is always a
 * reference to an environment variable resolved at run time.
 */
export const valueSourceSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('text'), text: z.string().max(5000, Key.TooLong) }),
  z.strictObject({ kind: z.literal('variable'), name: variableNameSchema }),
]);

const stepBase = {
  id: z.uuid(Key.InvalidId),
  label: z.string().trim().max(120, Key.TooLong).optional(),
  enabled: z.boolean().default(true),
};

/** Absolute http(s) URL, or a path relative to the environment's base URL. */
export const navigateUrlSchema = z.union(
  [
    z.url({ protocol: /^https?$/, message: Key.InvalidUrl }).max(2000, Key.TooLong),
    z
      .string()
      .regex(/^\/(?!\/)/, Key.InvalidUrl)
      .max(2000, Key.TooLong),
  ],
  Key.InvalidUrl,
);

const waitConditionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('visible'), target: locatorSchema }),
  z.strictObject({ kind: z.literal('hidden'), target: locatorSchema }),
  z.strictObject({
    kind: z.literal('url'),
    /** Substring that the page URL must contain. */
    contains: z.string(Key.Required).min(1, Key.Required).max(2000, Key.TooLong),
  }),
  z.strictObject({ kind: z.literal('delay'), ms: z.number().int().min(1).max(30_000) }),
]);

/** What an `assert` step verifies. Assertions retry until the step timeout and never act on the page. */
export const assertCheckSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('visible'), target: locatorSchema }),
  z.strictObject({ kind: z.literal('hidden'), target: locatorSchema }),
  z.strictObject({
    kind: z.literal('text'),
    target: locatorSchema,
    match: z.enum(['contains', 'equals']),
    expected: valueSourceSchema,
  }),
  z.strictObject({ kind: z.literal('value'), target: locatorSchema, expected: valueSourceSchema }),
  z.strictObject({
    kind: z.literal('count'),
    target: locatorSchema,
    comparison: z.enum(['equals', 'atLeast']),
    n: z.number().int().min(0).max(1000),
  }),
  z.strictObject({
    kind: z.literal('url'),
    contains: z.string(Key.Required).min(1, Key.Required).max(2000, Key.TooLong),
  }),
  z.strictObject({
    kind: z.literal('noFailedRequests'),
    /** Only requests whose address contains this text count; absent = every request. */
    urlContains: z.string().min(1, Key.Required).max(500, Key.TooLong).optional(),
  }),
  z.strictObject({
    kind: z.literal('title'),
    contains: z.string(Key.Required).min(1, Key.Required).max(500, Key.TooLong),
  }),
]);

export type AssertCheck = z.infer<typeof assertCheckSchema>;

/** Which tab a `switchTab` step moves to. */
export const TabTarget = { New: 'new', Previous: 'previous' } as const;
export type TabTarget = (typeof TabTarget)[keyof typeof TabTarget];

export const stepSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...stepBase, type: z.literal(StepType.Navigate), url: navigateUrlSchema }),
  z.strictObject({
    ...stepBase,
    type: z.literal(StepType.Click),
    target: locatorSchema,
    button: z.enum(['left', 'right', 'middle']).default('left'),
    doubleClick: z.boolean().default(false),
  }),
  z.strictObject({
    ...stepBase,
    type: z.literal(StepType.Fill),
    target: locatorSchema,
    value: valueSourceSchema,
  }),
  z.strictObject({
    ...stepBase,
    type: z.literal(StepType.Select),
    target: locatorSchema,
    option: z.strictObject({
      by: z.enum(['value', 'label']),
      value: z.string(Key.Required).max(500, Key.TooLong),
    }),
  }),
  z.strictObject({
    ...stepBase,
    type: z.literal(StepType.Check),
    target: locatorSchema,
    checked: z.boolean(),
  }),
  z.strictObject({
    ...stepBase,
    type: z.literal(StepType.Press),
    /** Playwright key name, e.g. `Enter`, `Control+A`. */
    key: z.string(Key.Required).min(1, Key.Required).max(40, Key.TooLong),
    /** Absent = the focused element. */
    target: locatorSchema.optional(),
  }),
  z.strictObject({ ...stepBase, type: z.literal(StepType.Hover), target: locatorSchema }),
  z.strictObject({
    ...stepBase,
    type: z.literal(StepType.Upload),
    target: locatorSchema,
    files: z
      .array(z.string(Key.Required).min(1, Key.Required).max(1000, Key.TooLong))
      .min(1, Key.Required)
      .max(10, Key.TooMany),
  }),
  z.strictObject({
    ...stepBase,
    type: z.literal(StepType.Drag),
    source: locatorSchema,
    target: locatorSchema,
  }),
  z.strictObject({
    ...stepBase,
    type: z.literal(StepType.WaitFor),
    condition: waitConditionSchema,
  }),
  z.strictObject({
    ...stepBase,
    type: z.literal(StepType.SwitchTab),
    /** `new`: the tab opened by the previous steps; `previous`: back to the tab before it. */
    to: z.enum([TabTarget.New, TabTarget.Previous]),
  }),
  z.strictObject({ ...stepBase, type: z.literal(StepType.Assert), check: assertCheckSchema }),
]);

export type Step = z.infer<typeof stepSchema>;

/** Names of the environment variables a step reads when it runs. */
export function stepVariableNames(step: Step): string[] {
  if (step.type === StepType.Fill && step.value.kind === 'variable') return [step.value.name];
  if (step.type === StepType.Assert) {
    const { check } = step;
    if ((check.kind === 'text' || check.kind === 'value') && check.expected.kind === 'variable') {
      return [check.expected.name];
    }
  }
  return [];
}
export type ValueSource = z.infer<typeof valueSourceSchema>;
