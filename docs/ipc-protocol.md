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

| Method                     | Params                          |
| -------------------------- | ------------------------------- |
| `browser.state_changed`    | `BrowserStateResource`          |
| `browser.install_progress` | `{ "percent": number \| null }` |

The shell re-emits them to the webview as the Tauri event `engine://notification`.
`engine://status` (`{ "running": boolean }`) reports the engine process state.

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
