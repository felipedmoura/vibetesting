# Development setup

## Windows (primary desktop target)

1. Install [Node.js 22.13+](https://nodejs.org), [Rust](https://rustup.rs) (MSVC toolchain) and
   the Visual Studio C++ Build Tools; WebView2 ships with Windows 10/11.
2. `corepack enable` (pnpm version is pinned in `package.json`).
3. Clone the repository **on the Windows filesystem** (e.g. `C:\dev\VibeTesting`).
   `node_modules` and Rust `target/` are OS-specific: do not share one checkout between WSL and
   Windows, and avoid building through `\\wsl$` (slow, and native binaries would not match).
4. `pnpm install`, then `pnpm dev`.

The app stores its data in `%APPDATA%\br.com.vibetesting.desktop\` (`vibetesting.sqlite`,
`browsers\`). Secrets are in Windows Credential Manager under `br.com.vibetesting.desktop`.

## Linux / WSL

The engine, storage, contracts and UI tests run without Tauri:

```bash
pnpm install
pnpm engine:browser-install   # or reuse ~/.cache/ms-playwright
pnpm test
```

Building the Tauri shell on Linux requires `libwebkit2gtk-4.1-dev`, `libsoup-3.0-dev`,
`libjavascriptcoregtk-4.1-dev`, `librsvg2-dev` and `libdbus-1-dev` (Secret Service for the
keychain). Browser integration tests set `VIBETESTING_TEST_BROWSERS_PATH` to use another
Chromium location.

## Running the engine alone

```bash
cd packages/engine
echo '{"jsonrpc":"2.0","id":1,"method":"system.ping"}' | pnpm start --data-dir ./.data
```
