# ADR 0001: Thin Rust shell, Node engine sidecar over stdio

- Status: accepted (Phase 1)

## Context

Playwright runs on Node.js. The product must be local-first, open no unnecessary ports and keep
the webview away from arbitrary system access.

## Decision

The Rust shell spawns the engine as a child process and talks NDJSON JSON-RPC over stdio. The
webview reaches the engine only through one allowlisted Tauri command. Domain logic and
persistence live in the engine (TypeScript), next to Playwright. The OS keychain stays in Rust.

## Consequences

- No TCP/HTTP server, so nothing is reachable from other processes or from pages under test.
- One language (TypeScript) for contracts, engine and UI; Rust stays small.
- Engine crashes are isolated and restarted by the shell.
- Packaged builds must ship a Node runtime (Tauri `externalBin`) and Playwright's files.
