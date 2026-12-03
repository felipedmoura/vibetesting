import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Browser } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  BrowserStatus,
  ErrorCode,
  LogAction,
  RpcMethod,
  RpcNotification,
  RunErrorKey,
  RunStatus,
  RunStepStatus,
  ShellMethod,
  type BrowserStateResource,
  type EnvironmentResource,
  type PageInspectionResource,
  type ProjectResource,
  type RunEvidenceResource,
  type RunRequestsResource,
  type RunResource,
  type RunSummaryResource,
  type WorkflowResource,
} from '@vibetesting/contracts';
import type { ShellClient } from '../src/rpc/shell-client.ts';
import {
  createTestEngine,
  errorOf,
  resultOf,
  testBrowsersPath,
  type TestEngine,
} from './helpers.ts';

const chromiumInstalled =
  existsSync(testBrowsersPath) &&
  readdirSync(testBrowsersPath).some((entry) => entry.startsWith('chromium-'));

const fixtureHtml = `<!doctype html><title>Fixture</title>
<h1>Welcome</h1>
<form action="/done" method="get">
  <label for="email">Email</label><input id="email" name="email" type="text">
  <label for="pw">Password</label><input id="pw" name="pw" type="password">
  <button type="submit">Sign in</button>
</form>
<a href="/popup" target="_blank">Open popup</a>
<iframe id="widget" src="/frame"></iframe>`;

const role = (value: string, name?: string, fallbacks: unknown[] = []) => ({
  strategy: 'role',
  value,
  ...(name === undefined ? {} : { name }),
  fallbacks,
});
const step = (fields: object) => ({ id: randomUUID(), ...fields });

/** Polls until a run leaves `running`; bindings and navigation are asynchronous. */
const pollOptions = { timeout: 20_000 };

describe.skipIf(!chromiumInstalled)('workflow runs (real Chromium)', () => {
  let server: Server;
  let baseUrl: string;
  let requested: string[];
  let test: TestEngine;
  let project: ProjectResource;
  let environment: EnvironmentResource;
  let shellCalls: { refs: string[] }[];
  let secretValues: Record<string, string | null>;
  let shellFails: boolean;

  const shell: ShellClient = {
    request: (method, params) => {
      expect(method).toBe(ShellMethod.SecretsGet);
      const { refs } = params as { refs: string[] };
      shellCalls.push({ refs });
      if (shellFails) return Promise.reject(new Error('shell down'));
      return Promise.resolve({
        values: Object.fromEntries(refs.map((ref) => [ref, secretValues[ref] ?? null])),
      }) as never;
    },
  };

  beforeAll(async () => {
    server = createServer((request, response) => {
      requested.push(request.url ?? '');
      response.setHeader('content-type', 'text/html');
      const path = (request.url ?? '/').split('?')[0];
      if (path?.startsWith('/api/')) {
        response.statusCode = path === '/api/fail' ? 500 : 200;
        response.end('{}');
        return;
      }
      response.end(
        path === '/'
          ? fixtureHtml
          : path === '/frame'
            ? '<title>Widget</title><label>Code <input name="code"></label><button>Send</button>'
            : path === '/net'
              ? "<title>Net</title><h1>Net</h1><script>fetch('/api/fail?token=abc123&x=1');fetch('/api/ok')</script>"
              : path === '/popup'
                ? '<title>Popup</title><label>Note <input name="note"></label><button onclick="window.close()">Close me</button>'
                : `<title>${path}</title><h1>${path}</h1>`,
      );
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  });

  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  beforeEach(async () => {
    requested = [];
    shellCalls = [];
    secretValues = {};
    shellFails = false;
    test = createTestEngine({ shell, stepTimeoutMs: 1500 });
    project = resultOf<ProjectResource>(await test.call(RpcMethod.ProjectsCreate, { name: 'App' }));
    environment = resultOf<EnvironmentResource>(
      await test.call(RpcMethod.EnvironmentsCreate, {
        projectId: project.id,
        name: 'Local',
        baseUrl,
      }),
    );
  });

  afterEach(() => test.close());

  const createWorkflow = async (steps: object[], name = 'Flow') =>
    resultOf<WorkflowResource>(
      await test.call(RpcMethod.WorkflowsCreate, {
        environmentId: environment.id,
        name,
        steps,
      } as never),
    );

  const startRun = async (workflowId: string) =>
    resultOf<RunResource>(await test.call(RpcMethod.RunsStart, { workflowId }));

  const getRun = async (id: string) =>
    resultOf<RunResource>(await test.call(RpcMethod.RunsGet, { id }));

  const finished = async (id: string) => {
    await expect
      .poll(async () => (await getRun(id)).status, pollOptions)
      .not.toBe(RunStatus.Running);
    return getRun(id);
  };

  const loginSteps = () => [
    step({ type: 'navigate', url: '/' }),
    step({
      type: 'fill',
      target: role('textbox', 'Email'),
      value: { kind: 'text', text: 'ana@example.com' },
    }),
    step({
      type: 'fill',
      target: role('textbox', 'Email'),
      value: { kind: 'text', text: 'ana@example.com' },
      enabled: false,
    }),
    step({ type: 'click', target: role('button', 'Sign in') }),
    step({ type: 'waitFor', condition: { kind: 'url', contains: '/done' } }),
  ];

  it('runs a workflow in the background, records every step and audits it', async () => {
    const workflow = await createWorkflow(loginSteps());
    const started = await startRun(workflow.id);

    expect(started).toMatchObject({ status: RunStatus.Running, version: 1, steps: [] });
    const run = await finished(started.id);

    expect(run.status).toBe(RunStatus.Passed);
    expect(run.finishedAt).not.toBeNull();
    expect(run.steps.map(({ status }) => status)).toEqual([
      RunStepStatus.Passed,
      RunStepStatus.Passed,
      RunStepStatus.Skipped,
      RunStepStatus.Passed,
      RunStepStatus.Passed,
    ]);
    expect(requested.some((url) => url.includes('email=ana%40example.com'))).toBe(true);

    const runNotifications = test.notifications.filter(({ method }) =>
      [RpcNotification.RunStateChanged, RpcNotification.RunStepFinished].includes(method as never),
    );
    expect(
      runNotifications.filter(({ method }) => method === RpcNotification.RunStepFinished),
    ).toHaveLength(5);
    const states = runNotifications
      .filter(({ method }) => method === RpcNotification.RunStateChanged)
      .map(({ params }) => (params as RunSummaryResource).status);
    expect(states).toEqual([RunStatus.Running, RunStatus.Passed]);

    expect(test.audit.listByEntity('run', run.id).map(({ action }) => action)).toEqual([
      LogAction.RunStarted,
      LogAction.RunFinished,
    ]);

    // The replay ends its browser session on its own.
    const browser = resultOf<BrowserStateResource>(await test.call(RpcMethod.BrowserStatus));
    expect(browser.status).toBe(BrowserStatus.Idle);

    const listed = resultOf<RunSummaryResource[]>(
      await test.call(RpcMethod.RunsList, { workflowId: workflow.id }),
    );
    expect(listed.map(({ id }) => id)).toEqual([run.id]);
  });

  it('keeps a snapshot of every page a run opens, replacing the previous one', async () => {
    const snapshot = async () =>
      resultOf<PageInspectionResource | null>(
        await test.call(RpcMethod.PagesSnapshot, { environmentId: environment.id, url: '/' }),
      );
    expect(await snapshot()).toBeNull();

    const workflow = await createWorkflow(loginSteps());
    await finished((await startRun(workflow.id)).id);

    const first = await snapshot();
    expect(first?.forms.flatMap(({ fields }) => fields.map(({ label }) => label))).toEqual([
      'Email',
      'Password',
    ]);
    expect(first?.screenshot?.data.length).toBeGreaterThan(100);

    await finished((await startRun(workflow.id)).id);
    const second = await snapshot();
    expect(second?.capturedAt).not.toBe(first?.capturedAt);
  });

  it('fetches a secret from the shell, only the ones the workflow uses, and never logs it', async () => {
    const used = resultOf<EnvironmentResource>(
      await test.call(RpcMethod.EnvironmentVariablesSet, {
        environmentId: environment.id,
        name: 'PASSWORD',
        isSecret: true,
        value: null,
      }),
    );
    const unused = resultOf<EnvironmentResource>(
      await test.call(RpcMethod.EnvironmentVariablesSet, {
        environmentId: environment.id,
        name: 'OTHER_SECRET',
        isSecret: true,
        value: null,
      }),
    );
    const usedRef = used.variables.find(({ name }) => name === 'PASSWORD')!.secretRef!;
    const unusedRef = unused.variables.find(({ name }) => name === 'OTHER_SECRET')!.secretRef!;
    secretValues = { [usedRef]: 'hunter2-s3cret', [unusedRef]: 'never-requested' };

    const workflow = await createWorkflow([
      step({ type: 'navigate', url: '/' }),
      step({
        type: 'fill',
        target: role('textbox', 'Password'),
        value: { kind: 'variable', name: 'PASSWORD' },
      }),
      step({ type: 'click', target: role('button', 'Sign in') }),
    ]);
    // The input has a label "Password" but no accessible role "textbox" (password): use label.
    const fixed = resultOf<WorkflowResource>(
      await test.call(RpcMethod.WorkflowsUpdate, {
        id: workflow.id,
        steps: [
          step({ type: 'navigate', url: '/' }),
          step({
            type: 'fill',
            target: { strategy: 'label', value: 'Password', fallbacks: [] },
            value: { kind: 'variable', name: 'PASSWORD' },
          }),
          step({ type: 'click', target: role('button', 'Sign in') }),
        ],
      } as never),
    );

    const run = await finished((await startRun(fixed.id)).id);

    expect(run.status).toBe(RunStatus.Passed);
    expect(shellCalls).toEqual([{ refs: [usedRef] }]);
    expect(requested.some((url) => url.includes('pw=hunter2-s3cret'))).toBe(true);
    expect(test.logs.join('')).not.toContain('hunter2-s3cret');
    expect(JSON.stringify(await getRun(run.id))).not.toContain('hunter2-s3cret');
  });

  it('fetches secrets used by assertions and keeps them out of the failure detail', async () => {
    const created = resultOf<EnvironmentResource>(
      await test.call(RpcMethod.EnvironmentVariablesSet, {
        environmentId: environment.id,
        name: 'EXPECTED',
        isSecret: true,
        value: null,
      }),
    );
    const ref = created.variables.find(({ name }) => name === 'EXPECTED')!.secretRef!;
    secretValues = { [ref]: 'Welcome' };
    const workflow = await createWorkflow([
      step({ type: 'navigate', url: '/' }),
      step({
        type: 'assert',
        check: {
          kind: 'text',
          target: role('heading', 'Welcome'),
          match: 'equals',
          expected: { kind: 'variable', name: 'EXPECTED' },
        },
      }),
      step({
        type: 'assert',
        check: {
          kind: 'text',
          target: role('heading', 'Welcome'),
          match: 'equals',
          expected: { kind: 'variable', name: 'EXPECTED' },
        },
      }),
    ]);
    secretValues = { [ref]: 'Other' };
    const run = await finished((await startRun(workflow.id)).id);

    expect(shellCalls).toEqual([{ refs: [ref] }]);
    expect(run.status).toBe(RunStatus.Failed);
    expect(run.steps[1]).toMatchObject({ errorKey: RunErrorKey.AssertionFailed });
    expect(run.steps[1]?.detail?.expected).toContain('$EXPECTED');
    expect(JSON.stringify(run)).not.toContain('Other');
  });

  it('records the network of a run, flags failures and lets an assertion check them', async () => {
    const workflow = await createWorkflow([
      step({ type: 'navigate', url: '/net' }),
      step({ type: 'assert', check: { kind: 'noFailedRequests', urlContains: '/api/ok' } }),
      step({ type: 'assert', check: { kind: 'noFailedRequests', urlContains: '/api/fail' } }),
    ]);
    const run = await finished((await startRun(workflow.id)).id);

    expect(run.status).toBe(RunStatus.Failed);
    expect(run.steps.map(({ status }) => status)).toEqual(['passed', 'passed', 'failed']);
    expect(run.steps[2]?.detail).toMatchObject({ expected: 'no failed requests' });
    expect(run.steps[2]?.detail?.actual).toContain('500');

    const { requests, dropped } = resultOf<RunRequestsResource>(
      await test.call(RpcMethod.RunsRequests, { id: run.id }),
    );
    expect(dropped).toBe(0);
    const failed = requests.filter((request) => request.failed);
    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({ method: 'GET', status: 500, resourceType: 'fetch' });
    // Credentials in the address are hidden before anything is stored.
    expect(failed[0]?.url).toContain('token=***');
    expect(failed[0]?.url).not.toContain('abc123');
    expect(requests.find(({ url }) => url.endsWith('/api/ok'))).toMatchObject({ status: 200 });

    expect(
      errorOf(await test.call(RpcMethod.RunsRequests, { id: randomUUID() })).data,
    ).toMatchObject({
      key: ErrorCode.RunNotFound,
    });
  });

  it('fails a step that needs a secret the shell cannot provide', async () => {
    shellFails = true;
    resultOf(
      await test.call(RpcMethod.EnvironmentVariablesSet, {
        environmentId: environment.id,
        name: 'PASSWORD',
        isSecret: true,
        value: null,
      }),
    );
    const workflow = await createWorkflow([
      step({ type: 'navigate', url: '/' }),
      step({
        type: 'fill',
        target: { strategy: 'label', value: 'Password', fallbacks: [] },
        value: { kind: 'variable', name: 'PASSWORD' },
      }),
    ]);

    const run = await finished((await startRun(workflow.id)).id);
    expect(run.status).toBe(RunStatus.Failed);
    expect(run.steps[1]).toMatchObject({ errorKey: RunErrorKey.VariableMissing });
  });

  it('finds elements inside an iframe', async () => {
    const inFrame = { frames: ['iframe[id="widget"]'] };
    const workflow = await createWorkflow([
      step({ type: 'navigate', url: '/' }),
      step({
        type: 'fill',
        target: { strategy: 'label', value: 'Code', fallbacks: [], ...inFrame },
        value: { kind: 'text', text: '1234' },
      }),
      step({ type: 'click', target: { ...role('button', 'Send'), ...inFrame } }),
      // Without the frame the same button cannot be found: it is not in the main page.
      step({ type: 'click', target: role('button', 'Send') }),
    ]);
    const run = await finished((await startRun(workflow.id)).id);

    expect(run.steps.map(({ status }) => status)).toEqual([
      RunStepStatus.Passed,
      RunStepStatus.Passed,
      RunStepStatus.Passed,
      RunStepStatus.Failed,
    ]);
  });

  it('follows a tab the page opens and comes back to the first one', async () => {
    const workflow = await createWorkflow([
      step({ type: 'navigate', url: '/' }),
      step({ type: 'click', target: role('link', 'Open popup') }),
      step({ type: 'switchTab', to: 'new' }),
      step({
        type: 'fill',
        target: { strategy: 'label', value: 'Note', fallbacks: [] },
        value: { kind: 'text', text: 'hello' },
      }),
      step({ type: 'click', target: role('button', 'Close me') }),
      step({ type: 'switchTab', to: 'previous' }),
      step({
        type: 'fill',
        target: { strategy: 'label', value: 'Email', fallbacks: [] },
        value: { kind: 'text', text: 'back@example.com' },
      }),
    ]);
    const run = await finished((await startRun(workflow.id)).id);

    expect(run.steps.map(({ status }) => status)).toEqual(Array(7).fill(RunStepStatus.Passed));
    expect(run.status).toBe(RunStatus.Passed);
  });

  it('fails clearly when no new tab opened', async () => {
    const workflow = await createWorkflow([
      step({ type: 'navigate', url: '/' }),
      step({ type: 'switchTab', to: 'new' }),
    ]);
    const run = await finished((await startRun(workflow.id)).id);

    expect(run.status).toBe(RunStatus.Failed);
    expect(run.steps[1]).toMatchObject({
      status: RunStepStatus.Failed,
      errorKey: RunErrorKey.TabNotFound,
    });
  });

  it('removes the screenshots of a run when its workflow is deleted', async () => {
    const workflow = await createWorkflow([
      step({ type: 'navigate', url: '/' }),
      step({ type: 'click', target: role('button', 'Does not exist') }),
    ]);
    const run = await finished((await startRun(workflow.id)).id);
    expect(run.status).toBe(RunStatus.Failed);
    const folder = join(test.dataDir, 'screenshots', run.id);
    expect(existsSync(folder)).toBe(true);

    await test.call(RpcMethod.WorkflowsDelete, { id: workflow.id });
    await expect.poll(() => existsSync(folder)).toBe(false);
  });

  it('records a failure with a screenshot and skips the remaining steps', async () => {
    const workflow = await createWorkflow([
      step({ type: 'navigate', url: '/' }),
      step({ type: 'click', target: role('button', 'Does not exist') }),
      step({ type: 'click', target: role('button', 'Sign in') }),
    ]);
    const run = await finished((await startRun(workflow.id)).id);

    expect(run.status).toBe(RunStatus.Failed);
    expect(run.steps.map(({ status }) => status)).toEqual([
      RunStepStatus.Passed,
      RunStepStatus.Failed,
      RunStepStatus.Skipped,
    ]);
    expect(run.steps[1]).toMatchObject({
      errorKey: RunErrorKey.LocatorNotFound,
      hasEvidence: true,
    });
    expect(run.steps[0]?.hasEvidence).toBe(false);

    const failedStepId = run.steps[1]!.stepId;
    const evidence = resultOf<RunEvidenceResource>(
      await test.call(RpcMethod.RunsEvidence, { runId: run.id, stepId: failedStepId }),
    );
    expect(evidence.mimeType).toBe('image/jpeg');
    // JPEG files start with the bytes FF D8 FF, which is "/9j/" in base64.
    expect(evidence.dataBase64.startsWith('/9j/')).toBe(true);

    expect(
      errorOf(
        await test.call(RpcMethod.RunsEvidence, { runId: run.id, stepId: run.steps[0]!.stepId }),
      ).data.key,
    ).toBe(ErrorCode.RunEvidenceNotFound);
  });

  it('flags a step that only worked through a fallback locator', async () => {
    const workflow = await createWorkflow([
      step({ type: 'navigate', url: '/' }),
      step({
        type: 'click',
        target: role('button', 'Old label', [{ strategy: 'css', value: 'button[type=submit]' }]),
      }),
    ]);
    const run = await finished((await startRun(workflow.id)).id);

    expect(run.status).toBe(RunStatus.Passed);
    expect(run.steps[1]).toMatchObject({ status: RunStepStatus.Passed, usedFallback: true });
  });

  it('refuses a second run while one is in progress and cancels the first on request', async () => {
    const workflow = await createWorkflow([
      step({ type: 'navigate', url: '/' }),
      step({ type: 'waitFor', condition: { kind: 'delay', ms: 20_000 } }),
    ]);
    const started = await startRun(workflow.id);

    expect(
      errorOf(await test.call(RpcMethod.RunsStart, { workflowId: workflow.id })).data.key,
    ).toBe(ErrorCode.RunBusy);

    const cancelled = resultOf<RunResource>(
      await test.call(RpcMethod.RunsCancel, { id: started.id }),
    );
    expect(cancelled.status).toBe(RunStatus.Cancelled);
    expect(cancelled.steps.at(-1)?.status).toBe(RunStepStatus.Skipped);
    expect(resultOf<BrowserStateResource>(await test.call(RpcMethod.BrowserStatus)).status).toBe(
      BrowserStatus.Idle,
    );

    expect(errorOf(await test.call(RpcMethod.RunsCancel, { id: started.id })).data.key).toBe(
      ErrorCode.RunNotRunning,
    );
  });

  it('treats closing the browser window mid-run as a cancel', async () => {
    const workflow = await createWorkflow([
      step({ type: 'navigate', url: '/' }),
      step({ type: 'waitFor', condition: { kind: 'delay', ms: 20_000 } }),
    ]);
    const started = await startRun(workflow.id);
    const active = (test.engine.services.browser as unknown as { active: { browser: Browser } })
      .active;
    await expect
      .poll(() => getRun(started.id).then(({ steps }) => steps.length), pollOptions)
      .toBe(1);
    await active.browser.contexts()[0]!.pages()[0]!.close();

    const run = await finished(started.id);
    expect(run.status).toBe(RunStatus.Cancelled);
  });

  describe('datasets', () => {
    const setDataset = (id: string, columns: string[], rows: string[][]) =>
      test.call(RpcMethod.WorkflowsDatasetSet, { id, columns, rows });

    const dataSteps = () => [
      step({ type: 'navigate', url: '/' }),
      step({
        type: 'fill',
        target: role('textbox', 'Email'),
        value: { kind: 'variable', name: 'EMAIL' },
      }),
      step({ type: 'click', target: role('button', 'Sign in') }),
      step({ type: 'waitFor', condition: { kind: 'url', contains: '/done' } }),
    ];

    const runsOf = async (workflowId: string) =>
      resultOf<RunSummaryResource[]>(await test.call(RpcMethod.RunsList, { workflowId }));

    it('stores a dataset, rejects a malformed one and audits only its shape', async () => {
      const workflow = await createWorkflow(dataSteps());
      expect(
        resultOf<{ columns: string[]; rows: string[][] }>(
          await test.call(RpcMethod.WorkflowsDatasetGet, { id: workflow.id }),
        ),
      ).toEqual({ columns: [], rows: [] });

      expect(errorOf(await setDataset(workflow.id, ['A', 'A'], [])).data.key).toBe(
        ErrorCode.Validation,
      );
      expect(errorOf(await setDataset(workflow.id, ['A', 'B'], [['only-one']])).data.key).toBe(
        ErrorCode.Validation,
      );
      expect(errorOf(await setDataset(workflow.id, ['not valid'], [])).data.key).toBe(
        ErrorCode.Validation,
      );

      const saved = resultOf<{ columns: string[]; rows: string[][] }>(
        await setDataset(workflow.id, ['EMAIL'], [['a@example.com'], ['b@example.com']]),
      );
      expect(saved.rows).toHaveLength(2);

      const logs = test.audit
        .listByEntity('workflow', workflow.id)
        .filter(({ action }) => action === LogAction.WorkflowDatasetUpdated);
      expect(logs).toHaveLength(1);
      expect(JSON.stringify(logs[0]?.newValue ?? null)).not.toContain('example.com');

      // No columns removes the dataset.
      await setDataset(workflow.id, [], []);
      expect(
        resultOf<{ columns: string[] }>(
          await test.call(RpcMethod.WorkflowsDatasetGet, { id: workflow.id }),
        ).columns,
      ).toEqual([]);
    });

    it('refuses a dataset run without rows', async () => {
      const workflow = await createWorkflow(dataSteps());
      expect(
        errorOf(await test.call(RpcMethod.RunsStart, { workflowId: workflow.id, useDataset: true }))
          .data.key,
      ).toBe(ErrorCode.DatasetEmpty);
    });

    it('runs once per row, a failing row does not stop the batch, values override variables', async () => {
      await test.call(RpcMethod.EnvironmentVariablesSet, {
        environmentId: environment.id,
        name: 'EMAIL',
        isSecret: false,
        value: 'from-environment@example.com',
      });
      const workflow = await createWorkflow([
        ...dataSteps().slice(0, 3),
        step({ type: 'waitFor', condition: { kind: 'url', contains: '/done' } }),
        step({
          type: 'assert',
          check: { kind: 'url', contains: 'email=ok' },
        }),
      ]);
      await setDataset(workflow.id, ['EMAIL'], [['ok'], ['bad'], ['ok']]);

      const first = resultOf<RunResource>(
        await test.call(RpcMethod.RunsStart, { workflowId: workflow.id, useDataset: true }),
      );
      expect(first.datasetRow).toBe(1);
      expect(first.batchId).not.toBeNull();

      await expect
        .poll(
          async () => {
            const runs = await runsOf(workflow.id);
            return runs.length === 3 && runs.every(({ status }) => status !== RunStatus.Running);
          },
          { timeout: 60_000 },
        )
        .toBe(true);

      const runs = (await runsOf(workflow.id)).sort(
        (a, b) => (a.datasetRow ?? 0) - (b.datasetRow ?? 0),
      );
      expect(runs.map(({ datasetRow }) => datasetRow)).toEqual([1, 2, 3]);
      expect(new Set(runs.map(({ batchId }) => batchId)).size).toBe(1);
      expect(runs.map(({ status }) => status)).toEqual([
        RunStatus.Passed,
        RunStatus.Failed,
        RunStatus.Passed,
      ]);
      // The dataset value, not the environment variable, reached the page.
      expect(requested.some((url) => url.includes('from-environment'))).toBe(false);
    }, 90_000);

    it('cancelling a batch run skips the rows that did not start', async () => {
      const workflow = await createWorkflow([
        step({ type: 'navigate', url: '/' }),
        step({ type: 'waitFor', condition: { kind: 'delay', ms: 20_000 } }),
      ]);
      await setDataset(workflow.id, ['EMAIL'], [['a'], ['b'], ['c']]);
      const started = resultOf<RunResource>(
        await test.call(RpcMethod.RunsStart, { workflowId: workflow.id, useDataset: true }),
      );
      await test.call(RpcMethod.RunsCancel, { id: started.id });
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const runs = await runsOf(workflow.id);
      expect(runs).toHaveLength(1);
      expect(runs[0]?.status).toBe(RunStatus.Cancelled);
    });

    it('deletes the dataset with its workflow', async () => {
      const workflow = await createWorkflow(dataSteps());
      await setDataset(workflow.id, ['EMAIL'], [['a']]);
      await test.call(RpcMethod.WorkflowsDelete, { id: workflow.id });
      expect(
        errorOf(await test.call(RpcMethod.WorkflowsDatasetGet, { id: workflow.id })).data.key,
      ).toBe(ErrorCode.WorkflowNotFound);
    });
  });

  it('reports unknown runs and workflows', async () => {
    expect(errorOf(await test.call(RpcMethod.RunsGet, { id: randomUUID() })).data.key).toBe(
      ErrorCode.RunNotFound,
    );
    expect(
      errorOf(await test.call(RpcMethod.RunsStart, { workflowId: randomUUID() })).data.key,
    ).toBe(ErrorCode.WorkflowNotFound);
    expect(
      errorOf(await test.call(RpcMethod.RunsList, { workflowId: randomUUID() })).data.key,
    ).toBe(ErrorCode.WorkflowNotFound);
  });
});
