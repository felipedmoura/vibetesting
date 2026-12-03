# Examples

A self-contained demo to try the terminal runner and the Playwright export without setting up
anything of your own.

| Path                   | What it is                                                                                         |
| ---------------------- | -------------------------------------------------------------------------------------------------- |
| `demo/server.mjs`      | A tiny local sign-up and checkout app (`http://127.0.0.1:4173`), in en, pt, es or fr (`DEMO_LANG`) |
| `demo/fixture.ts`      | The demo workflows and dataset, shared by the seed and the screenshot tooling                      |
| `seed.ts`              | Builds `examples/demo-data` with a project, environment, `EMAIL` variable and two workflows        |
| `demo/sign-up.spec.ts` | The same workflow exported as a standalone `@playwright/test` file                                 |

## Run it

```bash
pnpm engine:browser-install                 # once: downloads Chromium
node examples/demo/server.mjs &             # start the demo app
pnpm examples:seed                          # creates examples/demo-data
pnpm cli --data-dir examples/demo-data --browsers-dir ~/.cache/ms-playwright --project Demo
```

The runner prints `PASSED   Sign up` and `PASSED   Home page`, and exits with `0`. Open `examples/demo-data` in the desktop app
(or copy its `vibetesting.sqlite` into the app's data folder) to see the workflow, edit it and
browse the run history.

To run the exported test without VibeTesting:

```bash
npm i -D @playwright/test && npx playwright install chromium
npx playwright test examples/demo/sign-up.spec.ts
```

The spec reads `BASE_URL` (default `http://127.0.0.1:4173/`) and the `EMAIL` variable, so keep the demo
app running and set one: `EMAIL=ada@example.com npx playwright test examples/demo/sign-up.spec.ts`.
