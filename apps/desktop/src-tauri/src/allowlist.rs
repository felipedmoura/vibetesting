//! Engine methods the webview may call through `engine_request`.
//! Must mirror `RpcMethod` in packages/contracts (enforced by a test in
//! packages/engine/test/shell-allowlist.test.ts).

pub const ALLOWED_METHODS: &[&str] = &[
    "system.ping",
    "settings.get",
    "settings.update",
    "projects.list",
    "projects.get",
    "projects.create",
    "projects.update",
    "projects.delete",
    "environments.list",
    "environments.create",
    "environments.update",
    "environments.delete",
    "environments.variables.set",
    "environments.variables.delete",
    "workflows.list",
    "workflows.get",
    "workflows.create",
    "workflows.update",
    "workflows.delete",
    "workflows.step_shot",
    "folders.list",
    "folders.create",
    "folders.update",
    "folders.delete",
    "archive.set",
    "workflows.export",
    "workflows.dataset.get",
    "workflows.dataset.set",
    "runs.list",
    "runs.get",
    "runs.start",
    "runs.cancel",
    "runs.evidence",
    "runs.requests",
    "pages.inspect",
    "pages.snapshot",
    "pages.list",
    "ai.settings.get",
    "ai.settings.update",
    "ai.test",
    "ai.draft",
    "ai.cancel",
    "recorder.status",
    "recorder.start",
    "recorder.stop",
    "recorder.step_shot",
    "browser.status",
    "browser.install",
    "browser.launch",
    "browser.close",
];

/// Requests the engine may send to the shell (ADR 0004). Must mirror `ShellMethod`
/// in packages/contracts (enforced by packages/engine/test/shell-allowlist.test.ts).
pub const SHELL_METHODS: &[&str] = &["secrets.get"];

/// Mirrors MAX_SECRET_REFS_PER_REQUEST in packages/contracts/src/shell-protocol.ts.
pub const MAX_SECRET_REFS_PER_REQUEST: usize = 50;

/// Mirrors MAX_MESSAGE_BYTES in packages/contracts/src/rpc.ts.
pub const MAX_MESSAGE_BYTES: usize = 1024 * 1024;

pub fn is_allowed(method: &str) -> bool {
    ALLOWED_METHODS.contains(&method)
}

pub fn is_shell_method(method: &str) -> bool {
    SHELL_METHODS.contains(&method)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_unknown_methods() {
        assert!(is_allowed("projects.list"));
        assert!(!is_allowed("fs.read"));
        assert!(!is_allowed(""));
    }
}
