import { WORKFLOW_SCHEMA_VERSION } from '@vibetesting/workflow-schema';

/**
 * Compact description of the DSL for the model. A test checks that it names every step type, so
 * adding a step to `workflow-schema` without documenting it here fails the build.
 */
export const DSL_REFERENCE = `Workflow DSL (schema version ${WORKFLOW_SCHEMA_VERSION}). A step is a JSON object with a "type" and its fields.
Every step may also have: "id" (omit for new steps; keep it when editing an existing step), "label" (short text), "enabled" (boolean, default true).

Locator: { "strategy": "role"|"label"|"text"|"testId"|"css", "value": string, "name"?: string (accessible name, only with "role"), "fallbacks"?: up to 5 more { strategy, value, name? }, "frames"?: up to 3 CSS selectors of iframes, outermost first }.
Prefer role (value is the ARIA role, "name" the accessible name), then label, text, testId; use css only when nothing else identifies the element.
Only use locators that appear in the page readings below; if the page is unknown, say so in "needsInput" instead of guessing.

Step types:
- navigate: { "type": "navigate", "url": absolute http(s) URL or a path starting with "/" (relative to the environment base URL) }
- click: { "type": "click", "target": Locator, "button"?: "left"|"right"|"middle", "doubleClick"?: boolean }
- fill: { "type": "fill", "target": Locator, "value": { "kind": "text", "text": string } | { "kind": "variable", "name": string } }
- select: { "type": "select", "target": Locator, "option": { "by": "value"|"label", "value": string } }
- check: { "type": "check", "target": Locator, "checked": boolean }
- press: { "type": "press", "key": Playwright key name such as "Enter", "target"?: Locator }
- hover: { "type": "hover", "target": Locator }
- upload: { "type": "upload", "target": Locator, "files": 1 to 10 file paths }
- drag: { "type": "drag", "source": Locator, "target": Locator }
- waitFor: { "type": "waitFor", "condition": { "kind": "visible"|"hidden", "target": Locator } | { "kind": "url", "contains": string } | { "kind": "delay", "ms": 1..30000 } }
- assert: { "type": "assert", "check": one of { "kind": "visible"|"hidden", "target": Locator } | { "kind": "text", "target": Locator, "match": "contains"|"equals", "expected": value } | { "kind": "value", "target": Locator, "expected": value } | { "kind": "count", "target": Locator, "comparison": "equals"|"atLeast", "n": 0..1000 } | { "kind": "url"|"title", "contains": string } | { "kind": "noFailedRequests", "urlContains"?: string } } ("value" is a { "kind": "text", "text" } or { "kind": "variable", "name" } source; assertions retry until the step times out and never change the page)
- switchTab: { "type": "switchTab", "to": "new"|"previous" } ("new" follows a click that opened a tab)

Rules:
- Passwords and other secrets are ALWAYS { "kind": "variable", "name": ... } using one of the listed secret variables; never write a secret as text.
- Use only the listed variable names. If a needed variable does not exist, add a question to "needsInput".
- Start with a navigate step unless the page is already open from an earlier step.
- End a test with assert steps that prove the expected outcome (a message, a URL, a heading); use waitFor only to wait for something to appear before acting.`;

export const DSL_STEP_TYPES = [
  'navigate',
  'click',
  'fill',
  'select',
  'check',
  'press',
  'hover',
  'upload',
  'drag',
  'waitFor',
  'switchTab',
  'assert',
] as const;
