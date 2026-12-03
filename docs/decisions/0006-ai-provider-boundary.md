# ADR 0006: AI providers sit behind one interface; keys stay in the keychain

- Status: accepted (Phase 3)

## Context

The AI Test Builder sends text to a language model and receives a workflow draft. Vendors differ
in API shape, and users differ in what they may send to the cloud. The tool already keeps secrets
only in the OS keychain (ADR 0004) and validates every workflow against `workflow-schema`.

## Decision

- The engine talks to a `ModelProvider` interface in `packages/ai`. Three adapters ship in this
  phase: Anthropic, OpenAI-compatible (configurable base URL) and Ollama (local). Tests use a
  scripted fake; CI needs no network and no key.
- API keys use the existing secret-reference mechanism: the engine assigns each provider a
  keychain reference, the webview writes the key with `secret_store`, and the engine reads it with
  `secrets.get` (ADR 0004), keeps it in memory for one call and registers it with the logger
  scrubber. The webview can write a key but never read it back; no Rust change was needed.
- Requests are made by the engine process, not the webview; the CSP does not change.
- The model returns JSON that is validated with `workflow-schema` plus reference and locator
  checks. Invalid output gets at most two repair attempts; it is never patched silently and never
  saved or run without the user's approval.
- Which page readings may leave the machine is a user setting (`ai.sharing`): `ask` (confirm per
  request, the default), `always`, or `never` (page readings are not sent; a local provider is
  unaffected). Secret values and run evidence are never sent in any mode.
- Prompts and replies are not persisted and not logged. Audit entries carry provider, model, token
  counts and outcome only. Conversations live in the UI until the draft is saved or discarded.

## Consequences

- Adding a vendor is one adapter plus its fixture tests.
- A compromised engine could read any provider key by reference, the same exposure accepted in
  ADR 0004.
- Users who want conversation history per workflow need a later migration; deliberately left out
  of v1 because stored prompts can contain page data.
