<p align="center">
  <img src="apps/desktop/assets/logo.svg" width="96" alt="VibeTesting logo" />
</p>

<h1 align="center">VibeTesting</h1>

<p align="center"><strong>Vibe code. Vibe test. Ship confidently.</strong></p>

<p align="center">
  Open source visual E2E testing and AI-powered browser automation ·
  <a href="https://vibetesting.com.br">vibetesting.com.br</a>
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" /></a>
  <img alt="Node.js 22.13+" src="https://img.shields.io/badge/node-%E2%89%A5%2022.13-339933?logo=node.js&logoColor=white" />
  <img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white" />
  <img alt="TypeScript strict" src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white" />
  <a href="CONTRIBUTING.md"><img alt="PRs welcome" src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg" /></a>
</p>

---

<p align="center">
  <img src="docs/assets/demo.gif" width="760" alt="VibeTesting running a Sign up workflow step by step until it passes" />
</p>

VibeTesting lets anyone **record, describe or edit** a test scenario, run it in a real browser and
get evidence that the application actually worked. It is a **local-first desktop app**: projects
stay on your computer, tests run in an isolated Chromium, and no telemetry is collected.

## Why VibeTesting?

- **Local-first.** No account, no cloud, no telemetry. Data lives in a SQLite file on your machine.
- **Three ways to author.** Record in a real browser, describe the test in plain language, or edit
  the steps by hand. All three produce the same versioned, human-readable JSON
  ([DSL reference](docs/workflow-dsl.md)).
- **No lock-in.** Export any workflow as a standalone `@playwright/test` file, or run it headless
  from a terminal or CI.
- **Safe by design.** Secrets go to the OS keychain and never reach disk, the engine or logs.
  Sessions use a fresh, isolated browser profile, and navigation is restricted to an allowlist.
- **Bring your own AI.** OpenAI-compatible APIs, Anthropic or local models. Generated workflows are
  validated and need your approval before they run.

## Features

| Area                  | What you get                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Recorder**          | Captures clicks, typing, selections, uploads and more with semantic locators and fallbacks. Passwords are never captured. |
| **AI Test Builder**   | Natural language → validated workflow, conversational edits, approval before execution.                                   |
| **Workflows**         | Reorder, enable, parameterize and add waits to steps; organize them in folders.                                           |
| **Assertions**        | Verify visibility, text, values, counts, URL, title and failed requests, with a screenshot of the failing step.           |
| **Network**           | Inspect the requests a run made and assert on them.                                                                       |
| **Data-driven**       | Run a workflow once per row of a dataset.                                                                                 |
| **Reports**           | Run history with live progress, cancellation and downloadable HTML reports.                                               |
| **Environments**      | Base URL, environment type, variables, secrets and a navigation allowlist per environment.                                |
| **Playwright export** | Download a workflow as a standalone `@playwright/test` file.                                                              |
| **Terminal runner**   | Run workflows headless from a terminal or CI ([docs/ci.md](docs/ci.md)).                                                  |
| **Localized UI**      | English, Portuguese, Spanish and French.                                                                                  |

### Screenshots

The real desktop UI, captured by [`scripts/screenshots`](scripts/screenshots/README.md).

| Readable steps                                           | Evidence on failure                                                        |
| -------------------------------------------------------- | -------------------------------------------------------------------------- |
| ![Workflow steps](docs/assets/screenshots/workflow.webp) | ![A failed run with a screenshot](docs/assets/screenshots/failed-run.webp) |
| **Test data**                                            | **Run history**                                                            |
| ![Dataset](docs/assets/screenshots/dataset.webp)         | ![Runs](docs/assets/screenshots/runs.webp)                                 |

## Quick start

Requirements: Node.js ≥ 22.13, pnpm 10 (via `corepack enable`), Rust stable, and the
[Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS (WebView2 on Windows,
`libwebkit2gtk-4.1-dev` on Linux).

```bash
git clone https://github.com/felipedmoura/vibetesting.git
cd vibetesting
pnpm install
pnpm dev          # starts Vite and the Tauri app; the shell starts the engine
```

On first use the app downloads a dedicated Chromium for you. Windows notes are in
[docs/development.md](docs/development.md).

### Run workflows in CI

```bash
pnpm cli --data-dir ./e2e-data --project "My App"
```

See [docs/ci.md](docs/ci.md) for flags, exit codes, secrets and a GitHub Actions example, and
[`examples/`](examples/README.md) for a demo you can run in a minute.

## Architecture

```mermaid
flowchart LR
    UI["React UI<br/>(webview)"] -- "invoke" --> Shell["Rust shell<br/>(Tauri 2)"]
    Shell -- "stdio JSON-RPC" --> Engine["Node engine<br/>(sidecar)"]
    Engine --> PW["Playwright<br/>Chromium"]
    Engine --> DB[("SQLite")]
    Shell --- KC[("OS keychain")]
```

The UI holds no business rules, the Rust shell is a thin supervisor that owns the keychain, and the
engine owns the domain. See [docs/architecture.md](docs/architecture.md),
[docs/ipc-protocol.md](docs/ipc-protocol.md) and the [decision records](docs/decisions).

## Repository layout

| Path                       | Responsibility                                                   |
| -------------------------- | ---------------------------------------------------------------- |
| `apps/desktop`             | React + Vite UI (`src/`) and the Tauri/Rust shell (`src-tauri/`) |
| `packages/contracts`       | Shared Zod schemas, enums, RPC protocol types                    |
| `packages/workflow-schema` | The workflow DSL: schema, validation and versioning              |
| `packages/storage`         | SQLite database, migrations, repositories                        |
| `packages/execution`       | Workflow runner on top of Playwright, assertions, reports        |
| `packages/ai`              | AI providers and the natural-language test builder               |
| `packages/engine`          | JSON-RPC sidecar: services, audit, browser management, CLI       |
| `docs/`                    | Architecture, protocol, DSL, CI guide, decision records          |

## Development

```bash
pnpm install
pnpm engine:browser-install   # optional: Chromium for the integration tests
pnpm dev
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

## Roadmap

1. **Foundations** (done): desktop shell, projects, environments, persistence, browser management.
2. **Recorder** (done): capture interactions with semantic selectors, editable steps, replay.
3. **AI Test Builder** (done): natural language → validated workflow DSL, conversational edits,
   approval before execution, pluggable providers.
4. **Observability** (done): network inspector, assertions, screenshots, reports.
5. **Data-driven runs** (done): datasets, one run per row.
6. **Playwright export** (done): download a workflow as a standalone `@playwright/test` file.
7. **Terminal runner** (done): run workflows from a terminal or CI.
8. **Advanced** (next): reusable flows.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) to get set up and open your
first pull request.

## License

[Apache-2.0](LICENSE)
