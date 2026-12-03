import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { Database } from '@vibetesting/storage';
import { createEngine } from '../engine.ts';
import { createLogger } from '../logger.ts';
import { environmentSecrets, ExitCode, runWorkflows } from './run-workflows.ts';

const usage = `Usage: vibetesting-run --data-dir <dir> [--project <name|id>] [--workflow <name|id>]...
                       [--dataset] [--headed] [--browsers-dir <dir>]

Runs saved workflows in headless Chromium and exits with 0 when every run passed, 1 when one failed,
2 on a usage error. Secret variables NAME are read from the environment variable
VIBETESTING_SECRET_NAME. Close the desktop app first if it uses the same data directory.`;

const { values } = parseArgs({
  options: {
    'data-dir': { type: 'string' },
    'browsers-dir': { type: 'string' },
    project: { type: 'string' },
    workflow: { type: 'string', multiple: true, default: [] },
    dataset: { type: 'boolean', default: false },
    headed: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});

const dataDir = values['data-dir'];
if (values.help || !dataDir) {
  console.error(usage);
  process.exit(values.help ? 0 : ExitCode.Usage);
}
mkdirSync(dataDir, { recursive: true });

const database = Database.open(join(dataDir, 'vibetesting.sqlite'));

// Engine logs go to stderr, so stdout only carries the results.
const logger = createLogger();
const engine = createEngine({
  database,
  notifier: { notify: () => undefined },
  logger,
  dataDir,
  shell: environmentSecrets(database),
  browser: {
    browsersPath: values['browsers-dir'] ?? join(dataDir, 'browsers'),
    headless: !values.headed,
  },
});

let code: number;
try {
  code = await runWorkflows(
    engine,
    {
      ...(values.project === undefined ? {} : { project: values.project }),
      workflows: values.workflow,
      dataset: values.dataset,
      headless: !values.headed,
    },
    (line) => process.stdout.write(`${line}\n`),
  );
} finally {
  await engine.shutdown();
  database.close();
}
process.exit(code);
