# Screenshots and demo GIF

Regenerates the images used by the README and the landing page from the **real desktop UI**, in the
four interface languages (en, pt, es, fr).

## How it works

- The React UI runs on its Vite dev server in headless Chromium (Playwright).
- A small shim stands in for the Tauri bridge (`window.__TAURI_INTERNALS__`) and forwards every
  `invoke` to a **real in-process engine** (`createEngine`), so screens show real data and real runs.
- `examples/demo/server.mjs` serves a localized demo app; `scenario.ts` seeds a project, environment,
  secret variable, three workflows (one fails on purpose), a dataset and run history through the engine.
- The OS keychain is replaced by an in-memory stand-in, and nothing is written to your real data folder.

## Run it

```bash
pnpm engine:browser-install                 # once
cd packages/engine
node --import tsx ../../scripts/screenshots/capture.ts          # all languages, or e.g. "pt fr"
cd ../..
node scripts/screenshots/encode.mjs --landing ../vibetesting-landing-page --repo .
```

`capture.ts` writes PNGs and animation frames to `scripts/screenshots/.out/<locale>/` (git-ignored).
`encode.mjs` turns them into WebP/GIF: `public/shots/<locale>/` in the landing page and
`docs/assets/` in this repository (English only). It needs `sharp` (a dependency of the landing page).

The AI builder is not captured because it needs a provider and a key.
