# ADR 0005: Semantic locators with fallbacks, and secrets as variable references

- Status: accepted (Phase 2)

## Context

A recorded test must survive ordinary page changes, be readable by non-programmers and never carry
credentials. Two choices shape the DSL ([workflow-dsl.md](../workflow-dsl.md)): how elements are
identified, and how typed values (especially passwords) are represented.

## Decision

### Locators

- The recorder captures semantic candidates in a fixed order of stability: role with accessible
  name, label, text, test id, and CSS only as a last resort.
- A candidate is kept only if the engine verifies in the live page that it matches exactly one
  element (the one that was acted on). Ambiguous candidates are discarded.
- The best candidate becomes the preferred locator; up to five others are stored as ordered
  fallbacks. The runner tries them in order and reports when a fallback was used, so the user can
  refresh the step instead of discovering the drift when everything breaks.
- CSS locators are allowed but flagged as fragile in the UI.
- The user can choose another recorded candidate as preferred in the step editor. Free-form
  selector editing is intentionally not offered yet.

### Secrets

- A `fill` step holds either literal text or a reference to an environment variable by name.
  Password fields are recorded as the variable `PASSWORD`; the value is never sent from the page to
  the engine, and the recorder warns that a secret variable with that name must exist.
- Secret values stay in the OS keychain. When a run starts, the engine asks the shell for exactly
  the secrets its fill steps use ([ADR 0004](0004-engine-requests-secrets-from-shell.md)), keeps
  them in memory for the run and registers them with the logger so they are scrubbed.
- A missing variable fails only the step that needs it (`errors.run.variable_missing`).

## Consequences

- Workflows are plain data that can be exported, shared and reviewed without leaking credentials.
- Replay is robust to layout and styling changes, and fragile locators are visible rather than
  silent.
- A text-typed non-password secret (for example an API key in a text input) is still recorded as
  literal text. The user must convert such a step to a variable in the editor.
- Failure screenshots may show a secret if the page displays it in plain text.
- Locators that depend on dynamic text (counters, dates) need manual refinement; a future phase
  may add assisted repair.
