# ADR 0003: No roles in a single-user desktop app

- Status: accepted (Phase 1)

## Context

The project's architecture asks for centralized roles and permissions. VibeTesting Phase 1 is a
single-user local application without accounts.

## Decision

No role or permission enum yet. Authorization is replaced by Tauri capabilities (four commands
granted to the main window), the shell's method allowlist and strict schema validation in the
engine. See docs/architecture.md, "Permissions".

## Consequences

Introducing shared workspaces, remote execution or multiple users requires adding a permission
enum (`domain.action`) in `packages/contracts` and checks in engine services.
