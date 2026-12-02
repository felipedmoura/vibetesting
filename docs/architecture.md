# Architecture

VibeTesting follows the layer rules in a layered design, adapted to a
local desktop application. This document describes how they map onto the codebase.

## Processes

```
┌──────────────────────┐  invoke (4 commands)  ┌──────────────────────┐  NDJSON JSON-RPC  ┌───────────────────────┐
│ React UI (webview)    │ ────────────────────► │ Rust shell (Tauri 2)  │ ◄───────────────► │ Node engine (sidecar)  │
│ apps/desktop/src      │ ◄──────────────────── │ apps/desktop/src-tauri│    over stdio     │ packages/engine        │
└──────────────────────┘   events               └──────────┬───────────┘                    └──────────┬────────────┘
                                                           │ OS keychain                              │ SQLite, Playwright
```

- **UI** renders state and calls the engine only through `engine_request`. It holds no business
  rules and never sees secret values after they are typed.
- **Rust shell** is deliberately thin: it starts, supervises and restarts the engine, relays
  allowlisted methods, forwards notifications as Tauri events and owns the OS keychain. It opens
  no network port.
- **Engine** owns the domain: services, persistence, audit, browser lifecycle and, in later
  phases, recorder, runner and AI.

## Engine layers

| Concept               | Implementation                                                              |
| --------------------- | --------------------------------------------------------------------------- |
| Models                | `packages/storage/src/entities.ts` + repositories                           |
| Controllers           | `packages/engine/src/handlers/*`: validated params → service → resource     |
| Requests / validation | Zod schemas in `packages/contracts`, applied by `rpc/dispatcher.ts`         |
| Services              | `packages/engine/src/services/*`, with `set*` methods and transactions      |
| Data objects          | `CreateProjectData`, `UpdateProjectData`, … (inferred from Zod schemas)     |
| Resources             | `packages/engine/src/resources/*`; secrets are never exposed                |
| Events and listeners  | `events/domain-events.ts`, `events/event-bus.ts`, `audit/audit-listener.ts` |
| Log actions           | single `LogAction` enum in `packages/contracts/src/enums/log-action.ts`     |
| Errors                | `EngineError` with an `ErrorCode` that is also a translation key            |

### Partial updates

Update schemas make every field optional. JSON cannot carry `undefined`, so an **absent** field
means "do not change", `null` means "clear" (where allowed) and a value means "update". Services
coordinate the individual `set*` methods inside one transaction; each `set*` skips the write and
the event when the value did not change.

### Transactions and audit

`Database.transaction()` nests with savepoints. Domain events are dispatched synchronously
**inside** the transaction that caused them, so the audit record commits or rolls back together
with the change. The `audit_log` table rejects updates through a trigger, and no code path
deletes from it. Audit entries never contain variable values or secrets.

### Permissions (documented exception)

The architecture asks for roles and a permission enum. VibeTesting is a single-user local app
with no accounts, so roles would add complexity without protecting anything. The equivalent
controls are:

1. Tauri capabilities grant the webview only four app commands plus event listening.
2. `engine_request` relays only methods in `ALLOWED_METHODS` (Rust), mirrored from `RpcMethod`.
3. The engine validates every request against its Zod schema and rejects unknown fields.

If multi-user or remote features are added, a permission enum following `domain.action` must be
introduced in `packages/contracts`.

## Secrets

1. The UI creates a variable with `isSecret: true` and `value: null`.
2. The engine stores the name and a generated reference `vt-secret-<uuid>`.
3. The UI sends the value to the shell command `secret_store(secretRef, value)`, which writes the
   OS keychain.
4. When a variable, environment or project is deleted, or a secret becomes plain, the engine
   returns `releasedSecretRefs`; the shell deletes those entries and strips the field.

## Browser sessions

- Chromium is downloaded by Playwright's installer into `<app data>/browsers`.
- Each session uses `chromium.launch()` plus a new context: a fresh temporary profile, never the
  user's own.
- Top-level navigations outside the environment's base host and allowed domains are aborted
  (`ERR_BLOCKED_BY_CLIENT`) and the UI is told with `browser.navigation_blocked`, so it can name the
  host and offer to allow it. `restrictNavigation: false` on an environment turns the restriction
  off. The environment is read on every navigation, so edits apply to the open session.
  Sub-resources (CDNs, APIs) are not restricted, so the application keeps working.
- Closing the last window ends the session; the engine also closes the browser on shutdown.
- Phase 1 allows one session at a time.

## Recorder and runs

- **Recorder** (`RecorderService`): injects a passive capture script into the session with
  `context.exposeBinding`. Each captured event is verified by the engine (every locator candidate
  must match exactly one element) before it becomes a step of the draft. `recorder.stop` returns
  the draft; nothing is stored until `workflows.create`. Passwords never leave the page.
- **Workflows** (`WorkflowService`): the document is validated with `packages/workflow-schema`;
  every change of `steps` stores a new version. Deleting an environment or project deletes its
  workflows (the UI warns with a count first).
- **Runs** (`RunService`): one run at a time, executed in the background by `runWorkflow`
  (`packages/execution`). Progress is pushed as `run.state_changed` and `run.step_finished`
  notifications. A failed step stores a JPEG screenshot, fetched on demand with `runs.evidence`.
  Secret values are requested from the shell for the run only
  ([ADR 0004](decisions/0004-engine-requests-secrets-from-shell.md)).
- **Page inspector** (`PageInspectorService`): the step editor asks it to read the form controls of
  a page (`pages.inspect`) so the user can attach a variable name and value to each one. It uses a
  short headless session, keeps only locators verified unique, and proposes variable names.
- Format and locator rules: [workflow-dsl.md](workflow-dsl.md),
  [ADR 0005](decisions/0005-locators-and-secrets-in-the-dsl.md).

## Internationalization

UI strings live in `apps/desktop/src/i18n/locales/{en,pt,es,fr}.json`, one file per locale with
top-level keys per domain. Engine errors and validation issues carry translation keys only. Tests
enforce identical key sets, matching placeholders and coverage of every error code and enum label.
