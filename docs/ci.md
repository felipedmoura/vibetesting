# Running workflows from a terminal or CI

The runner uses the same engine as the desktop app, on the same data directory, and writes its
runs to the same history.

```text
pnpm cli --data-dir <dir> [--project <name|id>] [--workflow <name|id>]... [--dataset] [--headed]
```

- `--data-dir` is required: the folder that holds `vibetesting.sqlite` (the app's data folder, or a
  copy of it). Do not point the runner and the open app at the same folder at once.
- `--project` is optional when there is a single project. Without `--workflow`, every workflow of
  the project runs, one after another.
- `--dataset` runs each workflow once per row of its dataset.
- The browser is headless unless `--headed` is given. Chromium must already be installed in
  `--browsers-dir` (default `<data-dir>/browsers`); `pnpm engine:browser-install` installs it in the
  default test location.

Exit code: `0` when every run passed, `1` when a run failed, `2` on a usage error (unknown project
or workflow).

## Secrets

Secret variables live in the desktop keychain, which a terminal cannot read. The runner reads a
secret variable `PASSWORD` from the environment variable `VIBETESTING_SECRET_PASSWORD`. A secret
that is not set makes the step using it fail as a missing variable.

## GitHub Actions example

```yaml
name: e2e
on: [pull_request]
jobs:
  workflows:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: pnpm engine:browser-install
      - run: pnpm cli --data-dir ./e2e-data --browsers-dir ~/.cache/ms-playwright --project App
        env:
          VIBETESTING_SECRET_PASSWORD: ${{ secrets.E2E_PASSWORD }}
```

A runnable example lives in [`examples/`](../examples/README.md). `./e2e-data` must contain a `vibetesting.sqlite` with the project, environment and workflows
(copy it from the app's data folder). To run without VibeTesting at all, export a workflow as a
Playwright test instead.
