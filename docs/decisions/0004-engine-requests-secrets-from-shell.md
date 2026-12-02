# ADR 0004: The engine requests secret values from the shell

- Status: accepted (Phase 2)

## Context

Secret variable values live only in the OS keychain, which only the Rust shell reads. Replaying a
workflow needs them (for example a recorded password field) inside the engine, but the protocol
only flowed from the shell to the engine.

Rejected alternatives: letting the webview fetch the value and pass it on (the secret would cross
the UI, against "keychain only in Rust"); having the shell inject every secret of the environment
when a run starts (the shell does not know which variables a workflow uses).

## Decision

The engine may send JSON-RPC requests to the shell over the same stdio channel.

- Engine requests use string ids (`engine-N`), so they never collide with the shell's numeric ids.
  A line with both `id` and `method` is a request; a line with `id` and `result`/`error` is a
  response. Each side tells them apart by the presence of `method`.
- A fixed allowlist of shell methods (`ShellMethod` in `packages/contracts`, mirrored in
  `src-tauri/src/allowlist.rs`, enforced by a test). Today only `secrets.get`
  (`{ refs: string[] }` returns `{ values: { [ref]: string | null } }`).
- The shell accepts only well-formed secret references, at most 50 per request, and never logs
  values.
- The engine asks only for the secrets the workflow's fill steps use, keeps the values in memory
  for the duration of the run and drops them afterwards. Active secret values are registered with
  the logger, which scrubs them from any log line.
- A missing secret is not an error of the request: its value is `null` and the step that needs it
  fails with `errors.run.variable_missing`.

## Consequences

- The engine is trusted to ask only for what a run needs. A compromised engine process could read
  any secret by reference. Mitigations: no open ports, the tested page cannot reach the engine,
  strict allowlist and format checks. Restricting `secrets.get` to the duration of an active run
  would need the shell to track run state; deliberately left out for now.
- Failure screenshots can show a secret if the page reveals it in plain text (password fields are
  masked by the browser). Documented as a known limitation.
