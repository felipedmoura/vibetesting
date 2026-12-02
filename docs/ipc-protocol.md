# Engine IPC protocol

Newline-delimited JSON-RPC 2.0 over the engine process's stdin/stdout. One message per line, at
most 1 MiB (`MAX_MESSAGE_BYTES`). stdout carries protocol messages only; logs go to stderr as
redacted JSON lines.

## Request (shell → engine)

```json
{ "jsonrpc": "2.0", "id": 12, "method": "projects.create", "params": { "name": "Minha Aplicação" } }
```

`method` must be one of `RpcMethod` (`packages/contracts/src/enums/rpc-method.ts`). `params` is
validated by the method's schema in `rpcParamSchemas`; unknown fields are rejected.

## Success response

```json
{ "jsonrpc": "2.0", "id": 12, "result": { "id": "…", "name": "Minha Aplicação" } }
```

Optional `releasedSecretRefs: string[]` lists keychain entries that no record references any more.
The shell deletes them and returns only `result` to the UI.

## Error response

```json
{
  "jsonrpc": "2.0",
  "id": 12,
  "error": {
    "code": -32602,
    "message": "Invalid params",
    "data": {
      "key": "errors.validation",
      "issues": [{ "path": "name", "key": "validation.required" }]
    }
  }
}
```

| `code` | Meaning                                                    |
| ------ | ---------------------------------------------------------- |
| -32700 | Malformed JSON or too large (`id: null`)                   |
| -32600 | Invalid envelope                                           |
| -32601 | Unknown method                                             |
| -32602 | Invalid params (see `issues`)                              |
| -32603 | Internal error (details only in the engine log)            |
| -32000 | Domain error (`data.key`, e.g. `errors.project.not_found`) |

`data.key` and `issues[].key` are translation keys. `message` is technical English, never shown
as-is.

## Notifications (engine → shell, no `id`)

| Method                       | Params                                                |
| ---------------------------- | ----------------------------------------------------- |
| `browser.state_changed`      | `BrowserStateResource`                                |
| `browser.install_progress`   | `{ "percent": number \| null }`                       |
| `browser.navigation_blocked` | `{ projectId, environmentId, environmentName, host }` |
| `run.state_changed`          | `RunSummaryResource`                                  |
| `run.step_finished`          | `{ runId, step }`                                     |
| `recorder.state_changed`     | `RecorderStateResource`                               |
| `recorder.step_added`        | `{ index, step }`                                     |
| `recorder.step_replaced`     | `{ index, step }`                                     |
| `recorder.warning`           | `{ warning: RecorderWarning }`                        |

## Requests from the engine to the shell

The engine can ask the shell for things only it can do (ADR 0004). These are JSON-RPC requests
written on stdout with a **string** id (`engine-N`) and a `method`; the shell answers on the
engine's stdin with the same id and a `result` or `error`. A line carrying `id` and `method` is a
request, a line carrying `id` and `result`/`error` is a response, in both directions.

| Method        | Params               | Result                                  |
| ------------- | -------------------- | --------------------------------------- |
| `secrets.get` | `{ refs: string[] }` | `{ values: { [ref]: string \| null } }` |

At most 50 well-formed references per request (all are validated before any is read); a missing
keychain entry is `null`. The engine times out after 10 s and fails pending requests if the shell
goes away. Values are scrubbed from engine logs while a run holds them. The method list is
mirrored in `src-tauri/src/allowlist.rs` (`SHELL_METHODS`) and checked by a test.

## Runs

`runs.start { workflowId, headless? }` opens the browser (visible unless `headless: true`), starts
replaying the latest version of the workflow in the background and returns the run (status
`running`). Progress arrives as `run.step_finished` and `run.state_changed`. `runs.cancel { id }`
stops it; closing the browser window mid-run is also a cancel. One run at a time
(`errors.run.busy`); the replay closes its browser session when done, before reporting the end.

A failing step ends the run: that step is `failed` with an `errors.run.*` key and a JPEG
screenshot (`runs.evidence { runId, stepId }`, base64, at most 700 KB), the remaining steps are
`skipped`. `usedFallback: true` on a passed step means the preferred locator no longer matched and
a fallback did, so the workflow should be refreshed. Secret values used by `fill` steps are fetched
through `secrets.get` at the start of the run and are never stored in the run history.

## Recorder

`recorder.start { environmentId }` opens the managed browser with capture enabled and records the
initial `navigate` step. `recorder.stop` closes the browser if it is still open and returns the
**draft** `{ environmentId, steps, warnings }`; nothing is saved until the caller sends the steps to
`workflows.create`. `recorder.status` returns `{ status, environmentId, stepCount }` where status
is `idle`, `recording` or `finished` (the user closed the window; the draft awaits `recorder.stop`).

While recording, the engine photographs the page shortly after each step (JPEG, at most 400 KB,
150 per recording) under `<dataDir>/recordings/<recordingId>/<stepId>.jpg`. The draft carries
`recordingId` and `stepShots` (ids of the steps that have a picture); `recorder.step_shot
{ recordingId, stepId }` returns `{ mimeType, dataBase64 }`. Passing `recordingId` to
`workflows.create` moves the pictures of the steps it keeps to `<dataDir>/step-shots/<workflowId>/`;
`WorkflowResource.stepShots` lists them and `workflows.step_shot { workflowId, stepId }` serves
them. Unsaved recordings are removed when a recording starts or the engine boots, and the folder of
a deleted workflow (also through its environment or project) is swept. Missing pictures answer
`errors.step_shot.not_found`.

Only one recording or browser session exists at a time (`errors.recorder.busy`,
`errors.browser.busy`).

How events become steps:

- The page script reports click, fill, select, check and Enter/Escape. Passwords are never sent;
  they become `{ kind: "variable", name: "PASSWORD" }` and the warning `password_variable`.
- Each target is verified in the real page: a candidate is kept only if it matches exactly one
  element and that element is the one the user touched. If the click navigated away before the
  check ran, the page's own uniqueness count is used instead.
- Main-frame navigations that follow a recorded action within 2 s are the action's consequence
  and are not recorded; other navigations (address bar) become `navigate` steps.
- Not recorded in v1: actions inside frames (`frame_not_supported`), other tabs or windows
  (`page_not_supported`), file uploads, drag and drop, hover.

The shell re-emits them to the webview as the Tauri event `engine://notification`.
`engine://status` (`{ "running": boolean }`) reports the engine process state.

## Pages

`pages.inspect { environmentId, url }` opens `url` (absolute http(s), or a path relative to the
environment's base URL) in a short-lived headless session of that environment and returns
`{ url, title, forms: [{ inForm, fields }] }`. Each field has its `kind`, `label`, `name`,
`placeholder`, `required`, the `options` of a list, a `locator` verified to match exactly one element
(null if none did) and a proposed variable `suggestedName`. Values typed in the fields are never read.
It follows the same rules as any session: one at a time (`errors.browser.busy`), the environment's
navigation restriction applies, and a page that cannot be opened fails with
`errors.page.inspect_failed`.

The result also carries `screenshot` (`{ data, width, height }`, a base64 JPEG of the top of the page,
at most 1280x2400) and every field a `box` (`{ x, y, width, height }` as fractions of that image, null
when outside it), so the UI can draw numbered frames over the controls. The screenshot is taken before
anything is typed, so it holds no user data.

Each result also has `capturedAt`. The engine keeps the last reading of every page per environment
(table `page_snapshots`, replaced each time, removed with the environment), under the page's absolute
address without fragment. It is refreshed by `pages.inspect` and by every run: after a navigate step
passes, the run reads the page it opened (waiting at most 1.5 s for a form, best effort, failures
ignored). `pages.snapshot { environmentId, url }` returns the kept reading or `null`, without opening
a browser. Like run evidence, snapshots stay on the user's machine and may show what the page
displayed; unlike business data they are a cache, so they are not audited.

The desktop app (`apps/desktop/src/lib/page-inspections.ts`) asks for the snapshot first and only
calls `pages.inspect` for a page never read or on "Read again"; a small in-memory copy (12 pages,
2 minutes) makes reopening a page instant.

## Lifecycle

- The shell spawns the engine with `--data-dir <app data dir>`. In development it runs
  `node --import tsx packages/engine/src/main.ts`; packaged builds run the bundled `main.mjs`
  with the Node runtime shipped as a sidecar.
- When stdin closes, the engine finishes in-flight requests, closes the browser and exits.
- The shell restarts a crashed engine up to 5 times with increasing delay; pending requests fail
  with `errors.engine_unavailable`.

## Webview commands (UI → shell)

| Command          | Purpose                                                 |
| ---------------- | ------------------------------------------------------- |
| `engine_request` | Relay an allowlisted method; returns `result`           |
| `engine_status`  | `{ running }`                                           |
| `secret_store`   | Store a secret value under a `vt-secret-<uuid>` ref     |
| `secret_exists`  | Whether a value is stored (the value is never returned) |
