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

**Datasets.** `workflows.dataset.get { id }` / `workflows.dataset.set { id, columns, rows }` read and
replace the table of values of a workflow (1–20 unique variable names, up to 200 rows, cells up to
1000 characters; no columns removes it; it is deleted with the workflow). `runs.start` with
`useDataset: true` runs the workflow once per row, one after another: it returns the first run and
the others are announced by `run.state_changed`. A failing row does not stop the batch; cancelling
a run of the batch also cancels the rows not started. Dataset values replace environment variables
of the same name (secrets are never read from a dataset). Run summaries carry `batchId` and
`datasetRow` (1-based), both null for an ordinary run. Without rows, `errors.dataset.empty`.
The audit log (`workflow.dataset_updated`) records column names and row count, never cells.

A failing step ends the run: that step is `failed` with an `errors.run.*` key and a JPEG
screenshot (`runs.evidence { runId, stepId }`, base64, at most 700 KB), the remaining steps are
`skipped`. `usedFallback: true` on a passed step means the preferred locator no longer matched and
a fallback did, so the workflow should be refreshed. A failed assertion also carries `detail`
(`{ expected, actual }`, texts shorter than 200 characters, no secret values). Secret values used by `fill` steps are fetched
through `secrets.get` at the start of the run and are never stored in the run history. The same goes
for variables used as the expected text of an assertion.

`runs.requests { id }` returns `{ requests, dropped }`: the network requests of a finished run
(method, address, resource type, status, duration, `failed` for errors and status 400 or above), at
most 500, in order. Headers and bodies are never recorded, the fragment is dropped and values of
query parameters that look like credentials (token, key, secret, password, auth, session, sig,
code) are replaced by `***` before anything is stored. `dropped` counts requests past the limit.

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

`pages.list { environmentId }` returns `{ url, title, capturedAt }` for every stored reading, newest
first (used to choose which pages the AI builder may read).

## AI test builder

Design and decisions: [ADR 0006](decisions/0006-ai-provider-boundary.md).

- `ai.settings.get` returns `{ activeProvider, sharing, providers[] }`. All three providers
  (`anthropic`, `openai-compatible`, `ollama`) are always listed with `model`, `baseUrl` (empty =
  `defaultBaseUrl`), `needsApiKey`, `isLocal` and `apiKeyRef`. The reference is a keychain entry:
  the webview writes the key with the `secret_store` command and the engine reads it through
  `secrets.get`; the key never appears in a response, the database or logs.
- `ai.settings.update { activeProvider?, sharing?, providers? }` changes the choice, the
  page-sharing mode (`ask`, `always`, `never`) and per-provider model and address.
- `ai.draft { environmentId, instruction, pageUrls?, steps?, conversationId?, shareConfirmed? }`
  returns `{ conversationId, name, steps, notes, needsInput, warnings, sharedPageUrls, usage }`.
  A new draft omits `steps` and `conversationId`; a refinement sends the current steps and the id
  to continue. Nothing is saved: the caller uses `workflows.create`. Replies are validated against
  `workflow-schema` (two repair rounds at most), unknown variables are repaired, and form controls
  that match no stored page reading come back as `warnings`.
- Page readings (field names, labels, options, locators; no typed values, no screenshots) are sent
  only for `pageUrls` and only when allowed: `never` drops them, `ask` fails with
  `errors.ai.consent_required` unless `shareConfirmed` is true, `always` sends them. Local
  providers (Ollama, or an address on localhost) are exempt.
- `ai.test` makes a tiny request to check address, model and key. `ai.cancel` aborts the running
  request (`{ cancelled }`). Only one AI request runs at a time (`errors.ai.busy`).
- Notification `ai.progress { phase }` with `calling`, `validating` or `repairing`.
- Errors: `errors.ai.not_configured`, `unauthorized`, `rate_limited`, `unreachable`, `bad_reply`,
  `invalid_draft`, `cancelled`, `busy`, `consent_required`. Vendor messages are never forwarded.
- Conversations live in engine memory (five at most) and are never stored. The audit log records
  provider, model, outcome and token counts, never prompts or replies.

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

## Folders and archiving

`folders.list { projectId }`, `folders.create { projectId, parentId, name }`,
`folders.update { id, name?, parentId? }` (`parentId: null` moves to the root) and
`folders.delete { id }` group the recordings of a project. Folders nest up to 5 levels
(`errors.folder.too_deep`), names are unique among siblings (`errors.folder.name_taken`, ignoring
case), a folder cannot move into itself or its own sub-folders (`errors.folder.cycle`), and both
sides must be in the same project (`errors.folder.other_project`). Deleting a folder keeps its
contents: sub-folders and recordings move up one level. `workflows.update { id, folderId }` moves a
recording (`null` = the root); `WorkflowSummaryResource.folderId` tells where it is.

`archive.set { kind: 'project' | 'environment' | 'workflow', id, archived }` archives or restores;
resources carry `archivedAt`. An archived recording, or one whose environment or project is
archived, cannot run (`errors.run.archived`); recording into an archived environment fails with
`errors.environment.archived`.
