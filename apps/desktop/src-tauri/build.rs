fn main() {
    // Declaring the app's commands makes Tauri generate one permission per
    // command, so the webview can call only those granted in capabilities/.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "engine_request",
            "engine_status",
            "secret_store",
            "secret_exists",
        ]),
    ))
    .expect("failed to run tauri-build");
}
