mod allowlist;
mod commands;
mod engine;
mod error;
mod secrets;
mod shell_requests;

use engine::{EngineSupervisor, LaunchSpec};
use tauri::{Manager, RunEvent};

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            let spec = LaunchSpec::resolve(app.handle(), &data_dir)?;
            app.manage(EngineSupervisor::start(app.handle().clone(), spec));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::engine_request,
            commands::engine_status,
            commands::secret_store,
            commands::secret_exists,
        ])
        .build(tauri::generate_context!())
        .expect("failed to build the VibeTesting application")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                if let Some(engine) = app.try_state::<EngineSupervisor>() {
                    engine.shutdown();
                }
            }
        });
}
