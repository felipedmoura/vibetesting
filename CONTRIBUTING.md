# Contributing to VibeTesting

Thanks for helping! VibeTesting is built in small, verified steps. Please follow the rules below.

## Ground rules

- Code, identifiers, comments, docs and commits are in **English**. UI text goes through
  translation keys and ships in **en, pt, es and fr** in the same change.
- Business rules live in engine services, never in RPC handlers or React components.
- Every relevant change dispatches a domain event, which the audit listener records through the
  central `LogAction` enum.
- Secrets never reach SQLite, logs or the engine; they are stored only in the OS keychain.
- No mocked data in the product. Placeholder sections are disabled and labelled with the
  phase that delivers them.

## Workflow

1. Open an issue (bug or feature template) describing the problem.
2. Branch from `main`, keep commits small, use
   [Conventional Commits](https://www.conventionalcommits.org/) (`feat(engine): …`).
3. Before opening a PR run:
   ```bash
   pnpm typecheck && pnpm lint && pnpm format:check && pnpm test
   ```
   and, when touching `src-tauri`, `cargo fmt --check && cargo clippy && cargo test`.
4. Describe what changed, how it was tested and any limitation.

## Adding an engine method

1. Add the method to `RpcMethod` and its params schema/result type in `packages/contracts/src/rpc.ts`.
2. Add it to `ALLOWED_METHODS` in `apps/desktop/src-tauri/src/allowlist.rs` (a test enforces parity).
3. Implement the use case in a service, expose it through a handler and map it to a resource.
4. Add new error codes and UI strings to all four locale files (a test enforces coverage).
