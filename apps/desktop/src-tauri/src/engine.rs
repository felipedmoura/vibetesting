//! Supervises the Node.js engine sidecar: spawns it, relays JSON-RPC over
//! its stdio, forwards notifications to the webview and restarts it if it
//! crashes. No network port is ever opened.

use crate::allowlist::MAX_MESSAGE_BYTES;
use crate::error::CommandError;
use crate::secrets;
use crate::shell_requests;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::ffi::OsString;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use tokio::sync::oneshot;

pub const NOTIFICATION_EVENT: &str = "engine://notification";
pub const STATUS_EVENT: &str = "engine://status";
const MAX_RESTARTS: u32 = 5;
const SHUTDOWN_GRACE: Duration = Duration::from_secs(5);

/// How to start the engine process.
pub struct LaunchSpec {
    program: PathBuf,
    args: Vec<OsString>,
    cwd: Option<PathBuf>,
}

impl LaunchSpec {
    /// Development: run the TypeScript sources with the system Node and tsx.
    #[cfg(debug_assertions)]
    pub fn resolve(_app: &AppHandle, data_dir: &Path) -> Result<Self, String> {
        let engine_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("..")
            .join("..")
            .join("..")
            .join("packages")
            .join("engine");
        Ok(Self {
            program: PathBuf::from("node"),
            args: vec![
                "--disable-warning=ExperimentalWarning".into(),
                "--import".into(),
                "tsx".into(),
                engine_dir.join("src").join("main.ts").into(),
                "--data-dir".into(),
                data_dir.into(),
            ],
            cwd: Some(engine_dir),
        })
    }

    /// Release: run the bundled engine with the Node runtime shipped as a sidecar.
    #[cfg(not(debug_assertions))]
    pub fn resolve(app: &AppHandle, data_dir: &Path) -> Result<Self, String> {
        use tauri::path::BaseDirectory;
        use tauri::Manager;

        let executable = std::env::current_exe().map_err(|error| error.to_string())?;
        let directory = executable
            .parent()
            .ok_or("executable has no parent directory")?;
        let node = directory.join(if cfg!(windows) { "node.exe" } else { "node" });
        let entry = app
            .path()
            .resolve("engine/main.mjs", BaseDirectory::Resource)
            .map_err(|error| error.to_string())?;
        Ok(Self {
            program: node,
            args: vec![
                "--disable-warning=ExperimentalWarning".into(),
                entry.into(),
                "--data-dir".into(),
                data_dir.into(),
            ],
            cwd: None,
        })
    }
}

struct Shared {
    app: AppHandle,
    spec: LaunchSpec,
    child: Mutex<Option<Child>>,
    stdin: Mutex<Option<ChildStdin>>,
    pending: Mutex<HashMap<u64, oneshot::Sender<Value>>>,
    next_id: AtomicU64,
    restarts: AtomicU32,
    shutting_down: AtomicBool,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

pub struct EngineSupervisor {
    shared: Arc<Shared>,
}

impl EngineSupervisor {
    pub fn start(app: AppHandle, spec: LaunchSpec) -> Self {
        let shared = Arc::new(Shared {
            app,
            spec,
            child: Mutex::new(None),
            stdin: Mutex::new(None),
            pending: Mutex::new(HashMap::new()),
            next_id: AtomicU64::new(1),
            restarts: AtomicU32::new(0),
            shutting_down: AtomicBool::new(false),
        });
        if let Err(error) = spawn(&shared) {
            eprintln!("[vibetesting] could not start engine: {error}");
            schedule_restart(shared.clone());
        }
        Self { shared }
    }

    pub fn is_running(&self) -> bool {
        lock(&self.shared.stdin).is_some()
    }

    /// Sends one request and waits for its response message (result or error).
    pub async fn request(&self, method: &str, params: Value) -> Result<Value, CommandError> {
        let id = self.shared.next_id.fetch_add(1, Ordering::Relaxed);
        let line = format!(
            "{}\n",
            json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params })
        );
        if line.len() > MAX_MESSAGE_BYTES {
            return Err(CommandError::invalid_request("Request too large"));
        }

        let (sender, receiver) = oneshot::channel();
        lock(&self.shared.pending).insert(id, sender);
        if !write_line(&self.shared, &line) {
            lock(&self.shared.pending).remove(&id);
            return Err(CommandError::engine_unavailable("Engine is not running"));
        }

        receiver
            .await
            .map_err(|_| CommandError::engine_unavailable("Engine stopped before answering"))
    }

    /// Closes the engine's stdin (it then closes the browser and exits) and
    /// kills it if it does not exit within the grace period.
    pub fn shutdown(&self) {
        self.shared.shutting_down.store(true, Ordering::SeqCst);
        lock(&self.shared.stdin).take();
        let deadline = Instant::now() + SHUTDOWN_GRACE;
        loop {
            let mut guard = lock(&self.shared.child);
            let Some(child) = guard.as_mut() else { return };
            match child.try_wait() {
                Ok(Some(_)) => return,
                Ok(None) if Instant::now() < deadline => {
                    drop(guard);
                    thread::sleep(Duration::from_millis(100));
                }
                _ => {
                    let _ = child.kill();
                    let _ = child.wait();
                    return;
                }
            }
        }
    }
}

fn spawn(shared: &Arc<Shared>) -> Result<(), String> {
    let mut command = Command::new(&shared.spec.program);
    command
        .args(&shared.spec.args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if let Some(cwd) = &shared.spec.cwd {
        command.current_dir(cwd);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = command.spawn().map_err(|error| error.to_string())?;
    let stdout = child.stdout.take().ok_or("engine stdout unavailable")?;
    let stderr = child.stderr.take().ok_or("engine stderr unavailable")?;
    *lock(&shared.stdin) = child.stdin.take();
    *lock(&shared.child) = Some(child);
    let _ = shared.app.emit(STATUS_EVENT, json!({ "running": true }));

    let reader = shared.clone();
    thread::spawn(move || {
        for line in BufReader::new(stdout).lines() {
            match line {
                Ok(line) => handle_line(&reader, &line),
                Err(_) => break,
            }
        }
        handle_exit(reader);
    });
    thread::spawn(move || {
        for line in BufReader::new(stderr).lines().map_while(Result::ok) {
            eprintln!("[engine] {line}");
        }
    });
    Ok(())
}

/// Writes one protocol line to the engine's stdin; false if the engine is not running.
fn write_line(shared: &Shared, line: &str) -> bool {
    match lock(&shared.stdin).as_mut() {
        Some(stdin) => stdin
            .write_all(line.as_bytes())
            .and_then(|()| stdin.flush())
            .is_ok(),
        None => false,
    }
}

/// A line with both `id` and `method` is a request from the engine (ADR 0004).
/// It is answered on a worker thread because the keychain may block.
fn serve_engine_request(shared: &Arc<Shared>, message: &Value) {
    let (Some(id), Some(method)) = (
        message.get("id").and_then(Value::as_str),
        message.get("method").and_then(Value::as_str),
    ) else {
        return;
    };
    let (id, method) = (id.to_owned(), method.to_owned());
    let params = message.get("params").cloned().unwrap_or(Value::Null);
    let shared = shared.clone();
    thread::spawn(move || {
        let response = match shell_requests::handle(&method, &params, secrets::read) {
            Ok(result) => json!({ "jsonrpc": "2.0", "id": id, "result": result }),
            Err(error) => json!({
                "jsonrpc": "2.0",
                "id": id,
                "error": { "code": error.code, "message": error.message }
            }),
        };
        if !write_line(
            &shared,
            &format!(
                "{response}
"
            ),
        ) {
            eprintln!("[vibetesting] could not answer an engine request");
        }
    });
}

fn handle_line(shared: &Arc<Shared>, line: &str) {
    let Ok(message) = serde_json::from_str::<Value>(line) else {
        eprintln!("[vibetesting] ignored non-JSON engine output");
        return;
    };
    if message.get("method").is_some() && matches!(message.get("id"), Some(Value::String(_))) {
        serve_engine_request(shared, &message);
        return;
    }
    match message.get("id") {
        Some(Value::Number(number)) => {
            if let Some(sender) = number
                .as_u64()
                .and_then(|id| lock(&shared.pending).remove(&id))
            {
                let _ = sender.send(message);
            }
        }
        Some(Value::Null) => eprintln!("[vibetesting] engine rejected a message: {message}"),
        _ if message.get("method").is_some() => {
            let _ = shared.app.emit(NOTIFICATION_EVENT, message);
        }
        _ => {}
    }
}

fn handle_exit(shared: Arc<Shared>) {
    let child = lock(&shared.child).take();
    if let Some(mut child) = child {
        let _ = child.wait();
    }
    lock(&shared.stdin).take();
    // Dropping the senders makes every waiting request fail as "unavailable".
    lock(&shared.pending).clear();
    let _ = shared.app.emit(STATUS_EVENT, json!({ "running": false }));

    if !shared.shutting_down.load(Ordering::SeqCst) {
        schedule_restart(shared);
    }
}

fn schedule_restart(shared: Arc<Shared>) {
    let attempt = shared.restarts.fetch_add(1, Ordering::SeqCst) + 1;
    if attempt > MAX_RESTARTS {
        eprintln!("[vibetesting] engine keeps failing; giving up after {MAX_RESTARTS} restarts");
        return;
    }
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(u64::from(attempt)));
        if shared.shutting_down.load(Ordering::SeqCst) {
            return;
        }
        if let Err(error) = spawn(&shared) {
            eprintln!("[vibetesting] engine restart failed: {error}");
            schedule_restart(shared);
        }
    });
}
