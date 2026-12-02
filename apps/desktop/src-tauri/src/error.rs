use serde::Serialize;
use serde_json::{json, Value};

/// Error returned to the webview. Same shape as the engine's JSON-RPC error
/// object, so the UI handles both identically (`data.key` is a translation key).
#[derive(Debug, Serialize)]
pub struct CommandError {
    pub code: i64,
    pub message: String,
    pub data: Value,
}

impl CommandError {
    pub fn new(code: i64, key: &str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
            data: json!({ "key": key }),
        }
    }

    pub fn engine_unavailable(message: impl Into<String>) -> Self {
        Self::new(-32000, "errors.engine_unavailable", message)
    }

    pub fn invalid_request(message: impl Into<String>) -> Self {
        Self::new(-32600, "errors.invalid_request", message)
    }

    pub fn internal(message: impl Into<String>) -> Self {
        Self::new(-32603, "errors.internal", message)
    }

    /// Wraps an engine error object, falling back to an internal error if malformed.
    pub fn from_engine(error: Value) -> Self {
        serde_json::from_value::<EngineErrorObject>(error)
            .map(|object| Self {
                code: object.code,
                message: object.message,
                data: object.data,
            })
            .unwrap_or_else(|_| Self::internal("Malformed engine error"))
    }
}

#[derive(serde::Deserialize)]
struct EngineErrorObject {
    code: i64,
    message: String,
    data: Value,
}
