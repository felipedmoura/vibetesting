//! Serves requests the engine sends to the shell (ADR 0004). Only methods in
//! `SHELL_METHODS` are answered, and secret values go back to the engine only.

use crate::allowlist::{is_shell_method, MAX_SECRET_REFS_PER_REQUEST};
use crate::secrets;
use serde_json::{json, Map, Value};

/// JSON-RPC error returned to the engine. The message is generic on purpose.
#[derive(Debug, PartialEq, Eq)]
pub struct ShellError {
    pub code: i64,
    pub message: &'static str,
}

const METHOD_NOT_FOUND: ShellError = ShellError {
    code: -32601,
    message: "Method not allowed",
};
const INVALID_PARAMS: ShellError = ShellError {
    code: -32602,
    message: "Invalid params",
};

/// Answers one engine request. `read_secret` abstracts the keychain so the
/// rules can be tested without one.
pub fn handle(
    method: &str,
    params: &Value,
    read_secret: impl Fn(&str) -> Option<String>,
) -> Result<Value, ShellError> {
    if !is_shell_method(method) {
        return Err(METHOD_NOT_FOUND);
    }
    match method {
        "secrets.get" => secrets_get(params, read_secret),
        _ => Err(METHOD_NOT_FOUND),
    }
}

/// `{ refs: string[] }` returns `{ values: { [ref]: string | null } }`.
fn secrets_get(
    params: &Value,
    read_secret: impl Fn(&str) -> Option<String>,
) -> Result<Value, ShellError> {
    let refs = params
        .get("refs")
        .and_then(Value::as_array)
        .ok_or(INVALID_PARAMS)?;
    if refs.is_empty() || refs.len() > MAX_SECRET_REFS_PER_REQUEST {
        return Err(INVALID_PARAMS);
    }

    // Validate every reference first: nothing is read from the keychain unless all are well formed.
    let references = refs
        .iter()
        .map(|reference| {
            reference
                .as_str()
                .filter(|candidate| secrets::is_secret_ref(candidate))
                .ok_or(INVALID_PARAMS)
        })
        .collect::<Result<Vec<_>, _>>()?;

    let mut values = Map::new();
    for reference in references {
        values.insert(
            reference.to_owned(),
            read_secret(reference).map_or(Value::Null, Value::String),
        );
    }
    Ok(json!({ "values": values }))
}

#[cfg(test)]
mod tests {
    use super::*;

    const REF_A: &str = "vt-secret-0b6f1a52-3c2d-4e8f-9a1b-2c3d4e5f6a7b";
    const REF_B: &str = "vt-secret-1c7f2b63-4d3e-4f9a-8b2c-3d4e5f6a7b8c";

    fn keychain(reference: &str) -> Option<String> {
        (reference == REF_A).then(|| "hunter2".to_owned())
    }

    #[test]
    fn returns_values_and_null_for_missing_entries() {
        let result = handle("secrets.get", &json!({ "refs": [REF_A, REF_B] }), keychain).unwrap();
        assert_eq!(
            result,
            json!({ "values": { REF_A: "hunter2", REF_B: null } })
        );
    }

    #[test]
    fn rejects_methods_outside_the_allowlist() {
        assert_eq!(
            handle("fs.read", &json!({}), keychain),
            Err(METHOD_NOT_FOUND)
        );
    }

    #[test]
    fn rejects_malformed_references_before_touching_the_keychain() {
        let touched = std::cell::Cell::new(false);
        let probe = |_: &str| {
            touched.set(true);
            None
        };
        for refs in [
            json!(["../../etc/passwd"]),
            json!([REF_A, "vt-secret-nope"]),
            json!([42]),
        ] {
            assert_eq!(
                handle("secrets.get", &json!({ "refs": refs }), probe),
                Err(INVALID_PARAMS)
            );
        }
        assert!(!touched.get());
    }

    #[test]
    fn enforces_the_reference_count_limits() {
        assert_eq!(
            handle("secrets.get", &json!({ "refs": [] }), keychain),
            Err(INVALID_PARAMS)
        );
        let too_many = vec![REF_A; MAX_SECRET_REFS_PER_REQUEST + 1];
        assert_eq!(
            handle("secrets.get", &json!({ "refs": too_many }), keychain),
            Err(INVALID_PARAMS)
        );
        let at_limit = vec![REF_A; MAX_SECRET_REFS_PER_REQUEST];
        assert!(handle("secrets.get", &json!({ "refs": at_limit }), keychain).is_ok());
        assert_eq!(
            handle("secrets.get", &json!({}), keychain),
            Err(INVALID_PARAMS)
        );
    }
}
