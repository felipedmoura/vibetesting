import type { Locator, Step } from '@vibetesting/workflow-schema';

/** A control the model may target; the locator was verified unique when the page was read. */
export interface ContextField {
  kind: string;
  label: string | null;
  name: string | null;
  placeholder: string | null;
  required: boolean;
  options: string[];
  locator: Locator | null;
}

export interface ContextPage {
  url: string;
  title: string;
  fields: ContextField[];
}

export interface DraftContext {
  environmentName: string;
  baseUrl: string;
  /** Names only: values never reach the model. */
  variables: { name: string; secret: boolean }[];
  pages: ContextPage[];
  /** The draft being refined, ids included. */
  currentSteps?: Step[];
}
