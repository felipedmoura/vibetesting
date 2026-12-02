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
    "recorder.status",
    "recorder.start",
    "recorder.stop",
    "browser.status",
    "browser.install",
    "browser.launch",
    "browser.close",
];

/// Mirrors MAX_MESSAGE_BYTES in packages/contracts/src/rpc.ts.
pub const MAX_MESSAGE_BYTES: usize = 1024 * 1024;

pub fn is_allowed(method: &str) -> bool {
    ALLOWED_METHODS.contains(&method)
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
