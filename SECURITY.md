# Security policy

VibeTesting handles credentials, a browser it drives on your behalf and API keys for AI providers,
so security reports are taken seriously.

## Supported versions

The project is pre-1.0. Only the latest release and `main` receive security fixes.

## Reporting a vulnerability

**Do not open a public issue.** Use GitHub's private reporting instead: open the repository's
**Security** tab and choose **Report a vulnerability**. Include the affected version, steps to
reproduce and the impact you observed.

You can expect an acknowledgement within a few days and a status update as the fix progresses. Once
a fix is released we are happy to credit you, unless you prefer to stay anonymous.

## Scope

Of particular interest:

- **Secrets**: anything that makes a secret variable or an AI provider key reach SQLite, logs, the
  engine process, exported workflows, reports or Playwright exports. Secrets are meant to live only
  in the OS keychain.
- **Shell and sidecar boundary**: bypassing the method allowlist in
  `apps/desktop/src-tauri/src/allowlist.rs`, or making the Rust shell open a network port.
- **Browser isolation**: a session reading the user's personal browser profile, or escaping the
  navigation allowlist of an environment.
- **Generated content**: AI-generated or imported workflows that execute anything beyond the
  documented [workflow DSL](docs/workflow-dsl.md).

Out of scope: vulnerabilities in the applications you test, and issues that require an attacker who
already controls your machine or your keychain.
