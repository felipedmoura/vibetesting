import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { Database } from '@vibetesting/storage';
import { createEngine } from './engine.ts';
import { createLogger } from './logger.ts';
import { StdioServer } from './rpc/stdio-server.ts';

/**
 * Engine sidecar entry point, spawned by the desktop shell:
 *   node main.js --data-dir <app data dir> [--browsers-dir <dir>] [--headless]
 */
const { values } = parseArgs({
  options: {
    'data-dir': { type: 'string' },
    'browsers-dir': { type: 'string' },
    headless: { type: 'boolean', default: false },
  },
});

const logger = createLogger();
// stdout belongs to the protocol: route stray console output to stderr.
console.log = (...args: unknown[]) => logger.info(args.map(String).join(' '));
console.info = console.log;

const dataDir = values['data-dir'];
if (!dataDir) {
  logger.error('Missing required --data-dir argument');
  process.exit(2);
}
mkdirSync(dataDir, { recursive: true });

const database = Database.open(join(dataDir, 'vibetesting.sqlite'));
const server = new StdioServer(process.stdin, process.stdout, logger);
const engine = createEngine({
  database,
  notifier: server,
  logger,
  dataDir,
  shell: server,
  browser: {
    browsersPath: values['browsers-dir'] ?? join(dataDir, 'browsers'),
    headless: values.headless,
  },
});

async function shutdown(code: number): Promise<never> {
  await engine.shutdown();
  database.close();
  process.exit(code);
}

process.on('SIGTERM', () => void shutdown(0));
process.on('SIGINT', () => void shutdown(0));
process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception', { error });
  void shutdown(1);
});

logger.info('Engine started', { dataDir });
// Warm up Playwright so the first browser status answers quickly.
void engine.services.browser.state().catch(() => undefined);
// The shell closing our stdin means it exited: shut down with it.
await server.listen(engine.dispatcher);
await shutdown(0);
