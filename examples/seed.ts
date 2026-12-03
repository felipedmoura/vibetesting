// Creates examples/demo-data with a demo project and exports the workflow as a Playwright test.
//
//   pnpm examples:seed
//   pnpm cli --data-dir examples/demo-data --project Demo
import { randomUUID } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RpcMethod, type RpcResponseMessage } from '../packages/contracts/src/index.ts';
import { Database } from '../packages/storage/src/index.ts';
import { createEngine } from '../packages/engine/src/engine.ts';
import { createLogger } from '../packages/engine/src/logger.ts';
import { environmentSecrets } from '../packages/engine/src/cli/run-workflows.ts';

const root = dirname(fileURLToPath(import.meta.url));
const dataDir = join(root, 'demo-data');
rmSync(dataDir, { recursive: true, force: true });
mkdirSync(dataDir, { recursive: true });

const database = Database.open(join(dataDir, 'vibetesting.sqlite'));
const engine = createEngine({
  database,
  notifier: { notify: () => undefined },
  logger: createLogger(),
  dataDir,
  shell: environmentSecrets(database),
  browser: { browsersPath: join(dataDir, 'browsers'), headless: true },
});

let nextId = 1;
async function call<T>(method: RpcMethod, params: object): Promise<T> {
  const response: RpcResponseMessage = await engine.dispatcher.dispatch({
    jsonrpc: '2.0',
    id: nextId++,
    method,
    params,
  } as never);
  if ('error' in response) {
    throw new Error(`${method} failed: ${JSON.stringify(response.error)}`);
  }
  return response.result as T;
}

const role = (value: string, name: string) => ({ strategy: 'role', value, name, fallbacks: [] });
const step = (fields: object) => ({ id: randomUUID(), ...fields });

try {
  const project = await call<{ id: string }>(RpcMethod.ProjectsCreate, { name: 'Demo' });
  const environment = await call<{ id: string }>(RpcMethod.EnvironmentsCreate, {
    projectId: project.id,
    name: 'Local',
    baseUrl: 'http://127.0.0.1:4173/',
  });
  const workflow = await call<{ id: string }>(RpcMethod.WorkflowsCreate, {
    environmentId: environment.id,
    name: 'Sign up',
    steps: [
      step({ type: 'navigate', url: '/' }),
      step({ type: 'assert', check: { kind: 'visible', target: role('heading', 'Sign up') } }),
      step({
        type: 'fill',
        target: role('textbox', 'Email'),
        value: { kind: 'text', text: 'ada@example.com' },
      }),
      step({ type: 'click', target: role('button', 'Create account') }),
      step({ type: 'assert', check: { kind: 'url', contains: '/welcome' } }),
      step({
        type: 'assert',
        check: { kind: 'visible', target: role('heading', 'Welcome aboard') },
      }),
    ],
  });
  const exported = await call<{ fileName: string; content: string }>(RpcMethod.WorkflowsExport, {
    id: workflow.id,
  });
  const outputDir = join(root, 'demo');
  writeFileSync(join(outputDir, exported.fileName), exported.content);
  console.log(`Seeded ${dataDir}\nExported ${join(outputDir, exported.fileName)}`);
} finally {
  await engine.shutdown();
  database.close();
}
