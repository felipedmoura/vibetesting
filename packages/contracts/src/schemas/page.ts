import { z } from 'zod';
import { navigateUrlSchema, type Locator } from '@vibetesting/workflow-schema';
import { idSchema } from './common.ts';

export const inspectPageDataSchema = z.strictObject({
  environmentId: idSchema,
  /** Absolute http(s) URL, or a path relative to the environment's base URL. */
  url: navigateUrlSchema,
});

export type InspectPageData = z.infer<typeof inspectPageDataSchema>;

/** Kinds of form control the page inspector reports. */
export const PageFieldKind = {
  Text: 'text',
  Password: 'password',
  Email: 'email',
  Number: 'number',
  Tel: 'tel',
  Url: 'url',
  Search: 'search',
  Date: 'date',
  Textarea: 'textarea',
  Select: 'select',
  Checkbox: 'checkbox',
  Radio: 'radio',
} as const;

export type PageFieldKind = (typeof PageFieldKind)[keyof typeof PageFieldKind];

export interface PageFieldResource {
  kind: PageFieldKind;
  /** Visible label, falling back to aria-label, placeholder or title. */
  label: string | null;
  /** The control's `name` attribute. */
  name: string | null;
  placeholder: string | null;
  required: boolean;
  /** Choices of a `select` (their visible text); empty for other kinds. */
  options: string[];
  /** How a workflow finds this control, verified unique on the page; null when none was. */
  locator: Locator | null;
  /** Proposed variable name (e.g. `EMAIL`), unique within the page. */
  suggestedName: string;
}

export interface PageFormResource {
  /** False for controls that are not inside a `<form>`. */
  inForm: boolean;
  fields: PageFieldResource[];
}

export interface PageInspectionResource {
  /** Final address after redirects. */
  url: string;
  title: string;
  forms: PageFormResource[];
}
