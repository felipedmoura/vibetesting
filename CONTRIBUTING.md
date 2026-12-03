# Contributing to VibeTesting

Thanks for helping! This guide gets you from clone to pull request. By participating you agree to
follow the [Code of Conduct](CODE_OF_CONDUCT.md). Security issues go through the private channel in
[SECURITY.md](SECURITY.md), never a public issue.

## Getting started

Prerequisites: Node.js ≥ 22.13, pnpm 10 (`corepack enable`), Rust stable and the
[Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS. Windows notes are in
[docs/development.md](docs/development.md).

```bash
git clone https://github.com/felipedmoura/vibetesting.git
cd vibetesting
pnpm install
pnpm engine:browser-install   # Chromium, needed only by the integration tests
pnpm dev                      # Vite + Tauri; the shell starts the engine
```

Looking for something to work on? Pick an issue labelled
[`good first issue`](https://github.com/felipedmoura/vibetesting/labels/good%20first%20issue) or
[`help wanted`](https://github.com/felipedmoura/vibetesting/labels/help%20wanted), and comment so
nobody duplicates the effort.

## Where to change what

| I want to…                   | Look at                                                   |
| ---------------------------- | --------------------------------------------------------- |
| Change the UI                | `apps/desktop/src` (features in `features/`)              |
| Add or change a UI string    | `apps/desktop/src/i18n/locales/{en,pt,es,fr}.json`        |
| Add a workflow step or check | `packages/workflow-schema`, then `packages/execution`     |
| Change how a workflow runs   | `packages/execution`                                      |
| Add an AI provider           | `packages/ai`                                             |
| Change persistence           | `packages/storage` (add a migration, never edit old ones) |
| Add an RPC method            | see [Adding an engine method](#adding-an-engine-method)   |
| Change the Rust shell        | `apps/desktop/src-tauri/src`                              |

Labels follow the same split: `area:engine`, `area:desktop`, `area:ai`.

## Ground rules

- Code, identifiers, comments, docs and commits are in **English**. UI text goes through
  translation keys and ships in **en, pt, es and fr** in the same change.
- Business rules live in engine services, never in RPC handlers or React components.
- Every relevant change dispatches a domain event, which the audit listener records through the
  central `LogAction` enum.
- Secrets never reach SQLite, logs or the engine; they are stored only in the OS keychain.
- No mocked data in the product.

## Workflow

1. Open an issue (bug or feature template) describing the problem, or pick an existing one.
2. Branch from `main` and keep commits small. Use
   [Conventional Commits](https://www.conventionalcommits.org/): `feat(engine): …`,
   `fix(desktop): …`, `docs: …`.
3. Before opening a PR run:
   ```bash
   pnpm typecheck && pnpm lint && pnpm format:check && pnpm test
   ```
   and, when touching `src-tauri`, `cd apps/desktop/src-tauri && cargo fmt --check && cargo clippy && cargo test`.
4. Fill in the PR template: what changed, how you tested it and any limitation. Add or update
   tests with the change, and update the docs when behaviour changes.

## Adding an engine method

1. Add the method to `RpcMethod` and its params schema/result type in `packages/contracts/src/rpc.ts`.
2. Add it to `ALLOWED_METHODS` in `apps/desktop/src-tauri/src/allowlist.rs` (a test enforces parity).
3. Implement the use case in a service, expose it through a handler and map it to a resource.
4. Add new error codes and UI strings to all four locale files (a test enforces coverage).

## Decision records

Significant architectural choices are recorded in [docs/decisions](docs/decisions). If your change
alters one, add a new record instead of rewriting history.
