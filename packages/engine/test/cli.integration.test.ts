import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  RpcMethod,
  type EnvironmentResource,
  type ProjectResource,
  type WorkflowResource,
} from '@vibetesting/contracts';
import { environmentSecrets, ExitCode, runWorkflows } from '../src/cli/run-workflows.ts';
import { createTestEngine, resultOf, testBrowsersPath, type TestEngine } from './helpers.ts';

const chromiumInstalled =
  existsSync(testBrowsersPath) &&
  readdirSync(testBrowsersPath).some((entry) => entry.startsWith('chromium-'));

const role = (value: string, name?: string) => ({
  strategy: 'role',
  value,
  ...(name === undefined ? {} : { name }),
  fallbacks: [],
});
const step = (fields: object) => ({ id: randomUUID(), ...fields });

describe('terminal runner', () => {
  it('reads a secret from VIBETESTING_SECRET_<NAME>, never anything else', async () => {
    const test = createTestEngine();
    const project = resultOf<ProjectResource>(
      await test.call(RpcMethod.ProjectsCreate, { name: 'App' }),
    );
    const environment = resultOf<EnvironmentResource>(
      await test.call(RpcMethod.EnvironmentsCreate, {
        projectId: project.id,
        name: 'Local',
        baseUrl: 'http://127.0.0.1:1/',
      }),
    );
    const saved = resultOf<EnvironmentResource>(
      await test.call(RpcMethod.EnvironmentVariablesSet, {
        environmentId: environment.id,
        name: 'PASSWORD',
        isSecret: true,
        value: null,
      }),
    );
    const ref = saved.variables[0]!.secretRef!;
    const shell = environmentSecrets(test.database, {
      VIBETESTING_SECRET_PASSWORD: 's3cret',
      PASSWORD: 'wrong',
    });
    const { values } = await shell.request(
      'secrets.get' as never,
      { refs: [ref, 'unknown'] } as never,
    );
    expect(values).toEqual({ [ref]: 's3cret', unknown: null });
    await test.close();
  });

  describe.skipIf(!chromiumInstalled)('with Chromium', () => {
    let server: Server;
    let baseUrl: string;
    let test: TestEngine;
    let environment: EnvironmentResource;
    let lines: string[];

    beforeAll(async () => {
      server = createServer((request, response) => {
        response.setHeader('content-type', 'text/html');
        const path = (request.url ?? '/').split('?')[0];
        response.end(
          path === '/'
            ? '<title>Home</title><h1>Welcome</h1><form action="/done"><label>Email<input name="email"></label><button>Go</button></form>'
            : `<title>${path}</title><h1>${request.url}</h1>`,
        );
      });
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
    });
    afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

    beforeEach(async () => {
      lines = [];
      test = createTestEngine();
      const project = resultOf<ProjectResource>(
        await test.call(RpcMethod.ProjectsCreate, { name: 'App' }),
      );
      environment = resultOf<EnvironmentResource>(
        await test.call(RpcMethod.EnvironmentsCreate, {
          projectId: project.id,
          name: 'Local',
          baseUrl,
        }),
      );
    });
    afterEach(() => test.close());

    const create = async (name: string, steps: object[]) =>
      resultOf<WorkflowResource>(
        await test.call(RpcMethod.WorkflowsCreate, {
          environmentId: environment.id,
          name,
          steps,
        } as never),
      );
    const run = (options: Partial<Parameters<typeof runWorkflows>[1]> = {}) =>
      runWorkflows(
        test.engine,
        { workflows: [], dataset: false, headless: true, ...options },
        (line) => lines.push(line),
      );

    it('exits 0 when everything passes and 1 with the failing step when not', async () => {
      await create('Good', [
        step({ type: 'navigate', url: '/' }),
        step({ type: 'assert', check: { kind: 'visible', target: role('heading', 'Welcome') } }),
      ]);
      expect(await run()).toBe(ExitCode.Passed);
      expect(lines[0]).toMatch(/^passed\s+Good/i);

      lines = [];
      await create('Bad', [
        step({ type: 'navigate', url: '/' }),
        step({ type: 'assert', check: { kind: 'title', contains: 'Nope' } }),
      ]);
      expect(await run({ workflows: ['Bad'] })).toBe(ExitCode.Failed);
      expect(lines.join('\n')).toMatch(/FAILED\s+Bad/);
      expect(lines.join('\n')).toContain('step 2 (assert): errors.run.assertion_failed');
    }, 60_000);

    it('runs once per dataset row and reports usage errors', async () => {
      const workflow = await create('Rows', [
        step({ type: 'navigate', url: '/' }),
        step({
          type: 'fill',
          target: role('textbox', 'Email'),
          value: { kind: 'variable', name: 'EMAIL' },
        }),
        step({ type: 'click', target: role('button', 'Go') }),
        step({ type: 'assert', check: { kind: 'url', contains: 'email=ok' } }),
      ]);
      await test.call(RpcMethod.WorkflowsDatasetSet, {
        id: workflow.id,
        columns: ['EMAIL'],
        rows: [['ok'], ['bad']],
      });
      expect(await run({ dataset: true })).toBe(ExitCode.Failed);
      expect(lines.filter((line) => /\[row \d\]/.test(line))).toHaveLength(2);
      expect(lines.some((line) => /passed.*\[row 1\]/i.test(line))).toBe(true);

      lines = [];
      expect(await run({ workflows: ['Missing'] })).toBe(ExitCode.Usage);
      expect(lines[0]).toContain('Workflow not found');
      expect(await run({ project: 'Other' })).toBe(ExitCode.Usage);
    }, 90_000);
  });
});
