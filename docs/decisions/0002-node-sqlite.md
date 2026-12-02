# ADR 0002: SQLite through the built-in `node:sqlite`

- Status: accepted (Phase 1)

## Context

Persistence must be local, transactional and easy to package for Windows, macOS and Linux.

## Decision

Use Node's built-in synchronous `node:sqlite` module (Node ≥ 22.13) with append-only migrations
tracked by `PRAGMA user_version`, WAL mode and foreign keys.

## Consequences

- No native addon to compile or ship per platform (better-sqlite3 would need prebuilt binaries).
- In Node 22 the module prints an experimental warning; the engine disables it with
  `--disable-warning=ExperimentalWarning`. If the API changes, `Database` in
  `packages/storage/src/database.ts` is the only place to adapt (fallback: better-sqlite3).
