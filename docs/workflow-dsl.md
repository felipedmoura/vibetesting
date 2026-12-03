# Workflow DSL v1

A workflow is a JSON document validated by `packages/workflow-schema` (Zod). The recorder
produces it, the step editor changes it and the runner (`packages/execution`) replays it. The same
schema validates documents on every boundary: engine requests, storage reads and, later, imports
and AI generated drafts.

```json
{
  "schemaVersion": 1,
  "id": "6f0c…",
  "name": "Sign in and open the dashboard",
  "environmentId": "b2d1…",
  "steps": [
    { "id": "…", "type": "navigate", "enabled": true, "url": "/login" },
    {
      "id": "…",
      "type": "fill",
      "enabled": true,
      "target": { "strategy": "label", "value": "Email", "fallbacks": [] },
      "value": { "kind": "variable", "name": "EMAIL" }
    }
  ]
}
```

## Document

| Field           | Rule                                                            |
| --------------- | --------------------------------------------------------------- |
| `schemaVersion` | Literal `1`. Newer versions are rejected, never guessed.        |
| `id`            | UUID.                                                           |
| `name`          | 1 to 120 characters, unique within the project.                 |
| `environmentId` | UUID of the environment the workflow runs against.              |
| `steps`         | At most 500 steps; step ids must be unique inside the workflow. |

Saving a changed `steps` list stores a new version. Runs remember which version they executed.

## Steps

Every step has `id` (UUID), `enabled` (default `true`) and an optional `label` (up to 120
characters). A disabled step is skipped by the runner.

| `type`      | Fields                                                                                                                                |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `navigate`  | `url`: absolute http(s) URL, or a path starting with a single `/`, resolved against the environment base URL.                         |
| `click`     | `target`, `button` (`left`, `right`, `middle`; default `left`), `doubleClick` (default `false`).                                      |
| `fill`      | `target`, `value` (see [Typed values](#typed-values)).                                                                                |
| `select`    | `target`, `option`: `{ by: "value" or "label", value }`.                                                                              |
| `check`     | `target`, `checked` (boolean: check or uncheck).                                                                                      |
| `press`     | `key` (Playwright key name such as `Enter` or `Control+A`), optional `target`; without a target the focused element receives the key. |
| `hover`     | `target`.                                                                                                                             |
| `upload`    | `target`, `files`: 1 to 10 paths.                                                                                                     |
| `drag`      | `source`, `target`.                                                                                                                   |
| `waitFor`   | `condition` (see [Waits](#waits)).                                                                                                    |
| `switchTab` | `to`: `new` (the tab the previous steps opened) or `previous` (back to the tab before it).                                            |
| `assert`    | `check` (see [Assertions](#assertions)).                                                                                              |

`switchTab` follows the tabs a run opens: `new` waits for the oldest page opened and not yet used
(`errors.run.tab_not_found` if none opens in time), `previous` goes back to the tab that opened the
current one, even when the current one closed itself. Every other step acts on the active tab.

Navigation obeys the environment allowlist: a step that leaves the allowed domains fails with
`errors.run.navigation_blocked`.

### Assertions

An `assert` step verifies the page and never changes it. It retries until the step timeout, so slow
rendering does not fail it, and reports the last value seen.

| `check.kind`       | Fields                                                                                    |
| ------------------ | ----------------------------------------------------------------------------------------- |
| `visible`          | `target`.                                                                                 |
| `hidden`           | `target`: absent or not visible.                                                          |
| `text`             | `target`, `match` (`contains` or `equals`), `expected` (text or variable).                |
| `value`            | `target` (an input), `expected` (text or variable).                                       |
| `count`            | `target`, `comparison` (`equals` or `atLeast`), `n` (0 to 1000).                          |
| `url`              | `contains`.                                                                               |
| `title`            | `contains`.                                                                               |
| `noFailedRequests` | optional `urlContains`: no request so far in the run (to addresses containing it) failed. |

A failed assertion has the key `errors.run.assertion_failed` and a `detail` with `expected` and
`actual`. When the expected text is a variable, the detail shows `$NAME` and masks the value, so a
secret never reaches the run history.

### Waits

| `condition.kind` | Fields                                            |
| ---------------- | ------------------------------------------------- |
| `visible`        | `target`: wait until the element is visible.      |
| `hidden`         | `target`: wait until the element is gone.         |
| `url`            | `contains`: substring the page address must have. |
| `delay`          | `ms`: 1 to 30000.                                 |

Steps wait automatically for their element (Playwright actionability) with a timeout; explicit
waits are for things the page does on its own.

### Typed values

`fill` takes a value source:

- `{ "kind": "text", "text": "…" }`: literal text, up to 5000 characters.
- `{ "kind": "variable", "name": "PASSWORD" }`: the value of an environment variable, resolved when
  the run starts. Names match `^[A-Za-z_][A-Za-z0-9_]{0,63}$`.

A secret is never stored as text in a workflow. Password fields are recorded as the variable
`PASSWORD` and the recorder warns the user to create a secret variable with that name. See
[ADR 0005](decisions/0005-locators-and-secrets-in-the-dsl.md).

## Locators

A locator tells the runner how to find an element:

```json
{
  "strategy": "role",
  "value": "button",
  "name": "Sign in",
  "fallbacks": [{ "strategy": "text", "value": "Sign in" }]
}
```

| `strategy` | Meaning                                                       | Playwright call |
| ---------- | ------------------------------------------------------------- | --------------- |
| `role`     | ARIA role in `value`, accessible name in the optional `name`. | `getByRole`     |
| `label`    | Text of the associated `<label>`.                             | `getByLabel`    |
| `text`     | Visible text.                                                 | `getByText`     |
| `testId`   | `data-testid` value.                                          | `getByTestId`   |
| `css`      | CSS selector. Fragile: the UI flags it.                       | `locator`       |

- Text matches (`role` name, `label`, `text`) are exact, not substring.
- `name` is only valid with `role`.
- `value` is 1 to 500 characters.
- `fallbacks` holds up to 5 more candidates (same fields, no nesting). The runner tries the
  preferred locator and then each fallback in order; a locator that matches more than one element
  is not used. When a fallback was needed the run records `usedFallback` and the UI suggests
  re-recording the step.
- `frames` (optional, up to 3) lists a CSS selector for each `<iframe>` element that holds the
  target, outermost first (for example `["iframe[id=\"payment\"]"]`). Every candidate then applies
  inside the last iframe (`frameLocator`). The recorder fills it in when the user acts inside a frame.

## Recording rules worth knowing

- Candidates are ranked role, label, text, testId, css and only kept when they match exactly one
  element on the page.
- Password values are never sent to the engine.
- Two quick clicks on the same element become one `doubleClick`.
- A navigation within 2 seconds of an action is treated as its consequence and not recorded as a
  separate `navigate` step.
- Actions inside iframes are recorded with the `frames` that lead to the element (up to 3 levels
  deep; deeper ones are skipped with a warning).
- A tab the page opens (a `target="_blank"` link, `window.open`) is followed: the recorder adds a
  `switchTab` step with `to: "new"` right after the action that opened it, and records the actions
  there. When that tab closes it adds `switchTab` with `to: "previous"`. At most 5 tabs are followed,
  and navigations inside an opened tab are not recorded as steps.

## Evolving the format

Add fields as optional with defaults when possible. A breaking change bumps
`WORKFLOW_SCHEMA_VERSION` and adds a migration in `migrateWorkflow`; stored documents are migrated
before validation.
