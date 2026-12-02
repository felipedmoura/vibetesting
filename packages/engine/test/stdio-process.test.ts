import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BrowserStatus, ErrorCode, RpcMethod } from '@vibetesting/contracts';

const entry = join(import.meta.dirname, '..', 'src', 'main.ts');

/** Spawns the engine exactly as the desktop shell does in development. */
describe('engine process over stdio', () => {
  let dataDir: string;
  let child: ChildProcessWithoutNullStreams;
  let responses: Map<number, Record<string, unknown>>;
  let notifications: Record<string, unknown>[];
  let waiters: Map<number, (message: Record<string, unknown>) => void>;
  let nextId: number;

  beforeEach(() => {
    dataDir = mkdtempSync(join(tmpdir(), 'vibetesting-engine-'));
    responses = new Map();
    notifications = [];
    waiters = new Map();
    nextId = 1;
    child = spawn(
      process.execPath,
      [
        '--disable-warning=ExperimentalWarning',
        '--import',
        'tsx',
        entry,
        '--data-dir',
        dataDir,
        '--browsers-dir',
        join(dataDir, 'no-browsers'),
        '--headless',
      ],
      { cwd: join(import.meta.dirname, '..') },
    );
    createInterface({ input: child.stdout }).on('line', (line) => {
      const message = JSON.parse(line) as Record<string, unknown>;
      if (typeof message.id === 'number') {
        responses.set(message.id, message);
        waiters.get(message.id)?.(message);
      } else {
        notifications.push(message);
      }
    });
  });

  afterEach(async () => {
    // Windows keeps the SQLite file locked until the child has really exited.
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise((resolve) => child.once('exit', resolve));
      child.kill();
      await exited;
    }
    rmSync(dataDir, { recursive: true, force: true });
  });

  function request(method: string, params: unknown = {}): Promise<Record<string, unknown>> {
    const id = nextId++;
    const done = new Promise<Record<string, unknown>>((resolve) => waiters.set(id, resolve));
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return done;
  }

  it('persists data across restarts in the data directory', async () => {
    const created = await request(RpcMethod.ProjectsCreate, { name: 'Persisted' });
    expect(created).toHaveProperty('result.name', 'Persisted');

    child.stdin.end();
    const exitCode = await new Promise((resolve) => child.once('exit', resolve));
    expect(exitCode).toBe(0);

    child = spawn(
      process.execPath,
      ['--disable-warning=ExperimentalWarning', '--import', 'tsx', entry, '--data-dir', dataDir],
      { cwd: join(import.meta.dirname, '..') },
    );
    createInterface({ input: child.stdout }).on('line', (line) => {
      const message = JSON.parse(line) as { id: number };
      waiters.get(message.id)?.(message as unknown as Record<string, unknown>);
    });
    const listed = await request(RpcMethod.ProjectsList);
    expect(listed).toHaveProperty(['result', 0, 'name'], 'Persisted');
  });

  it('reports a missing browser and refuses to launch', async () => {
    const status = await request(RpcMethod.BrowserStatus);
    expect(status).toHaveProperty('result.status', BrowserStatus.NotInstalled);

    const project = await request(RpcMethod.ProjectsCreate, {
      name: 'App',
      initialEnvironment: { name: 'Staging', baseUrl: 'https://staging.example.com' },
    });
    const environments = await request(RpcMethod.EnvironmentsList, {
      projectId: (project.result as { id: string }).id,
    });
    const environmentId = (environments.result as { id: string }[])[0]!.id;

    const launch = await request(RpcMethod.BrowserLaunch, { environmentId });
    expect(launch).toHaveProperty('error.data.key', ErrorCode.BrowserNotInstalled);
  });

  it('keeps stdout protocol-only and survives malformed input', async () => {
    child.stdin.write('not json\n');
    const ping = await request(RpcMethod.SystemPing);
    expect(ping).toHaveProperty('result.engineVersion');
    expect(responses.size).toBe(1);
    expect(notifications).toEqual([
      expect.objectContaining({ error: expect.objectContaining({ code: -32700 }) }),
    ]);
  });
});
