//! Commands exposed to the webview. Each one is granted explicitly in
//! capabilities/default.json; nothing else crosses the IPC boundary.

use crate::allowlist;
use crate::engine::EngineSupervisor;
use crate::error::CommandError;
use crate::secrets;
use serde::Serialize;
use serde_json::{json, Value};
use tauri::State;

/// Relays one allowlisted request to the engine and returns its `result`.
/// Secrets the engine reports as released are purged from the keychain here,
/// so they are never left behind and never reach the webview.
#[tauri::command]
pub async fn engine_request(
    engine: State<'_, EngineSupervisor>,
    method: String,
    params: Option<Value>,
) -> Result<Value, CommandError> {
    if !allowlist::is_allowed(&method) {
        return Err(CommandError::new(
            -32601,
            "errors.unknown_method",
            format!("Method not allowed: {method}"),
        ));
    }

    let response = engine
        .request(&method, params.unwrap_or_else(|| json!({})))
        .await?;
    if let Some(error) = response.get("error") {
        return Err(CommandError::from_engine(error.clone()));
    }
    if let Some(Value::Array(references)) = response.get("releasedSecretRefs") {
        references
            .iter()
            .filter_map(Value::as_str)
            .for_each(secrets::release);
    }
    Ok(response.get("result").cloned().unwrap_or(Value::Null))
}

#[derive(Serialize)]
pub struct EngineStatus {
    running: bool,
}

#[tauri::command]
pub fn engine_status(engine: State<'_, EngineSupervisor>) -> EngineStatus {
    EngineStatus {
        running: engine.is_running(),
    }
}

/// Stores a secret variable's value under the reference the engine assigned.
#[tauri::command]
pub fn secret_store(secret_ref: String, value: String) -> Result<(), CommandError> {
    secrets::store(&secret_ref, &value)
}

/// Tells whether a value was stored; the value itself is never returned.
#[tauri::command]
pub fn secret_exists(secret_ref: String) -> Result<bool, CommandError> {
    secrets::exists(&secret_ref)
}
