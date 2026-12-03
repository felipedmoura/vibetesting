<p align="center">
  <img src="apps/desktop/assets/logo.svg" width="96" alt="VibeTesting logo" />
</p>

<h1 align="center">VibeTesting</h1>

<p align="center"><strong>Vibe code. Vibe test. Ship confidently.</strong></p>

<p align="center">
  Open source visual E2E testing and AI-powered browser automation ·
  <a href="https://vibetesting.com.br">vibetesting.com.br</a>
</p>

---

VibeTesting lets anyone record, describe or edit a test scenario, run it in a real browser and get
evidence that the application actually worked. It is a **local-first desktop app**: projects stay on
your computer, tests run in an isolated Chromium, and no telemetry is collected.

> **Status: Phase 5 (data-driven runs).** Projects, environments, secret variables, browser
> management, recording, editing, replaying, the AI Test Builder, assertions, network capture,
> reports and runs over datasets work today. Reusable flows, Playwright export, a CLI and CI/CD
> come next (see [Roadmap](#roadmap)).

## What works today

- Projects and environments (base URL, environment type, navigation allowlist).
- Variables per environment. Secrets go to the OS keychain (Windows Credential Manager, macOS
  Keychain, Secret Service) and never to disk, the engine or logs.
- One-click download of a dedicated Chromium. Sessions always use a fresh, isolated profile and
  never your personal browser profile.
- Opening a headed browser on an environment, with top-level navigation restricted to allowed
  domains (a blocked address is explained in the app and can be allowed in one click; the
  restriction can be turned off per environment).
- Interface in English, Portuguese, Spanish and French.

## Architecture in one picture

```
React UI (webview) ──invoke──► Rust shell (Tauri 2) ──stdio JSON-RPC──► Node engine ──► Playwright / Chromium
                                  │ OS keychain                              │ SQLite (node:sqlite)
```

See [docs/architecture.md](docs/architecture.md) and [docs/ipc-protocol.md](docs/ipc-protocol.md).

## Repository layout

| Path                 | Responsibility                                                   |
| -------------------- | ---------------------------------------------------------------- |
| `apps/desktop`       | React + Vite UI (`src/`) and the Tauri/Rust shell (`src-tauri/`) |
| `packages/contracts` | Shared Zod schemas, enums, RPC protocol types                    |
| `packages/storage`   | SQLite database, migrations, repositories                        |
| `packages/engine`    | JSON-RPC sidecar: services, audit, browser management            |
| `docs/`              | Architecture, protocol, decision records                         |

## Development

Requirements: Node.js ≥ 22.13, pnpm 10 (via `corepack enable`), Rust stable, and the
[Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS (WebView2 on Windows,
`libwebkit2gtk-4.1-dev` on Linux).

```bash
pnpm install
pnpm engine:browser-install   # optional: Chromium for the engine's integration tests
pnpm dev                      # starts Vite and the Tauri app (the shell starts the engine)
```

Quality checks:

```bash
pnpm typecheck && pnpm lint && pnpm format:check && pnpm test
cd apps/desktop/src-tauri && cargo fmt --check && cargo clippy && cargo test
```

Packaging (bundles the engine, Playwright and the Node runtime as a sidecar):

```bash
pnpm --filter @vibetesting/desktop bundle
```

- **Recorder**: record clicks, typing, selections, uploads and more in the dedicated browser,
  with semantic locators and backups. Passwords are never captured; they become a secret
  variable.
- **Workflows**: review, rename and edit steps (reorder, enable, change parameters, choose
  locators, add waits), stored as versioned JSON ([DSL reference](docs/workflow-dsl.md)).
- **Runs**: replay a workflow (headed by default), watch it live, cancel it, and see the history
  with a screenshot of the failing step.

Windows notes are in [docs/development.md](docs/development.md).

## Roadmap

1. **Foundations** (done): desktop shell, projects, environments, persistence, browser management.
2. **Recorder** (done): capture interactions with semantic selectors, editable steps, replay.
3. **AI Test Builder** (done): natural language → validated workflow DSL, conversational edits, approval
   before execution, pluggable providers (OpenAI-compatible, Anthropic, local models).
4. **Observability** (done): network inspector, assertions, screenshots, reports.
5. **Data-driven runs** (done): datasets, one run per row.
6. **Playwright export** (done): download a workflow as a standalone `@playwright/test` file.
7. **Terminal runner** (done): run workflows from a terminal or CI, see [docs/ci.md](docs/ci.md).
8. **Advanced**: reusable flows.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Licensed under [Apache-2.0](LICENSE).
