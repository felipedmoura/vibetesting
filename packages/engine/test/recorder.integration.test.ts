import { existsSync, readdirSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Browser, Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ErrorCode,
  LogAction,
  RecorderStatus,
  RecorderWarning,
  RpcMethod,
  RpcNotification,
  type EnvironmentResource,
  type ProjectResource,
  type RecorderDraftResource,
  type RecorderStateResource,
  type StepShotResource,
  type WorkflowResource,
} from '@vibetesting/contracts';
import { stepSchema, type Step } from '@vibetesting/workflow-schema';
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
<a href="/about">About us</a>
<form action="/done" method="get">
  <label for="email">Email</label><input id="email" name="email" type="text">
  <label for="pw">Password</label><input id="pw" name="pw" type="password">
  <label for="plan">Plan</label>
  <select id="plan" name="plan"><option value="">Choose</option><option value="pro">Pro plan</option></select>
  <label><input type="checkbox" name="terms"> Accept terms</label>
  <button type="submit">Sign in</button>
</form>
<button>Delete</button><button>Delete</button>
<button data-testid="solo">Solo action</button>
<a href="/popup" target="_blank">Open popup</a>
<iframe id="widget" src="/frame"></iframe>`;

/** Bindings are asynchronous; the default 1 s poll is too short on a loaded machine. */
const pollOptions = { timeout: 15_000 };

describe.skipIf(!chromiumInstalled)('recorder (real Chromium)', () => {
  let server: Server;
  let baseUrl: string;
  let test: TestEngine;
  let environment: EnvironmentResource;

  beforeAll(async () => {
    server = createServer((request, response) => {
      response.setHeader('content-type', 'text/html');
      const path = (request.url ?? '/').split('?')[0];
      response.end(
        path === '/'
          ? fixtureHtml
          : path === '/frame'
            ? '<title>Widget</title><button>Inside</button>'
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
    test = createTestEngine();
    const project = resultOf<ProjectResource>(
      await test.call(RpcMethod.ProjectsCreate, { name: 'Fixture' }),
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

  const recorder = () => test.engine.services.recorder;
  const start = async () =>
    resultOf<RecorderStateResource>(
      await test.call(RpcMethod.RecorderStart, { environmentId: environment.id }),
    );
  const stop = async () => resultOf<RecorderDraftResource>(await test.call(RpcMethod.RecorderStop));
  const stepCount = () => recorder().state().stepCount;
  const page = (): Page => {
    const active = (test.engine.services.browser as unknown as { active: { browser: Browser } })
      .active;
    return active.browser.contexts()[0]!.pages()[0]!;
  };

  it('does not record the browser error page of a blocked address', async () => {
    await start();
    const p = page();

    await expect(p.goto('http://blocked.example.test/')).rejects.toThrow(/ERR_BLOCKED_BY_CLIENT/);
    // Give any (wrongly) recorded navigation time to arrive before asserting.
    await new Promise((resolve) => setTimeout(resolve, 500));

    const { steps } = await stop();
    expect(steps.map(({ type }) => type)).toEqual(['navigate']);
    expect(steps.every((step) => stepSchema.safeParse(step).success)).toBe(true);
    expect(JSON.stringify(steps)).not.toContain('chrome-error');
  });

  it('records a form flow with semantic locators and never stores the password', async () => {
    expect(await start()).toMatchObject({ status: RecorderStatus.Recording, stepCount: 1 });
    const p = page();

    await p.locator('#email').click();
    await p.locator('#email').pressSequentially('ana@example.com');
    await p.locator('#plan').focus(); // blur commits the typed value
    await expect.poll(stepCount, pollOptions).toBe(2);

    await p.keyboard.press('ArrowDown');
    await expect.poll(stepCount, pollOptions).toBe(3);

    await p.locator('#pw').click();
    await p.locator('#pw').pressSequentially('s3cret-value');
    await p.getByLabel('Accept terms').check();
    await expect.poll(stepCount, pollOptions).toBe(5);

    await p.getByRole('button', { name: 'Sign in' }).click();
    await expect.poll(stepCount, pollOptions).toBe(6);
    await p.waitForURL(/\/done/);

    const draft = await stop();
    const { steps } = draft;

    expect(steps.map(({ type }) => type)).toEqual([
      'navigate',
      'fill',
      'select',
      'fill',
      'check',
      'click',
    ]);
    for (const step of steps) expect(stepSchema.safeParse(step).success).toBe(true);

    expect(steps[0]).toMatchObject({ type: 'navigate', url: '/' });
    const email = steps[1] as Extract<Step, { type: 'fill' }>;
    expect(email.value).toEqual({ kind: 'text', text: 'ana@example.com' });
    expect(email.target).toMatchObject({ strategy: 'role', value: 'textbox', name: 'Email' });
    expect(email.target.fallbacks.map(({ strategy }) => strategy)).toEqual(['label', 'css']);

    expect(steps[2]).toMatchObject({ type: 'select', option: { by: 'value', value: 'pro' } });

    const password = steps[3] as Extract<Step, { type: 'fill' }>;
    expect(password.value).toEqual({ kind: 'variable', name: 'PASSWORD' });
    expect(JSON.stringify(draft)).not.toContain('s3cret-value');
    expect(draft.warnings).toContain(RecorderWarning.PasswordVariable);

    expect(steps[4]).toMatchObject({
      type: 'check',
      checked: true,
      target: { strategy: 'role', value: 'checkbox', name: 'Accept terms' },
    });
    expect(steps[5]).toMatchObject({
      type: 'click',
      target: { strategy: 'role', value: 'button', name: 'Sign in' },
    });

    expect(recorder().state().status).toBe(RecorderStatus.Idle);
    expect(test.audit.listByEntity('recorder', environment.id).map(({ action }) => action)).toEqual(
      [LogAction.RecordingStarted, LogAction.RecordingStopped],
    );
  });

  it('uses a unique CSS locator when role and text are ambiguous', async () => {
    await start();
    await page().getByRole('button', { name: 'Delete' }).nth(1).click();
    await expect.poll(stepCount, pollOptions).toBe(2);

    const recorded = test.notifications
      .filter(({ method }) => method === RpcNotification.RecorderStepAdded)
      .at(-1)?.params as { step: Extract<Step, { type: 'click' }> };
    expect(recorded.step.target.strategy).toBe('css');
    // The recorded selector must identify exactly one element on the live page.
    await expect(page().locator(recorded.step.target.value).count()).resolves.toBe(1);

    await stop();
  });

  it('keeps the test id as a fallback behind the role locator', async () => {
    await start();
    await page().getByTestId('solo').click();
    await expect.poll(stepCount, pollOptions).toBe(2);

    const { steps } = await stop();
    const click = steps[1] as Extract<Step, { type: 'click' }>;
    expect(click.target).toMatchObject({ strategy: 'role', value: 'button', name: 'Solo action' });
    expect(click.target.fallbacks).toContainEqual({ strategy: 'testId', value: 'solo' });
  });

  it('merges a double click into one step', async () => {
    await start();
    await page().getByTestId('solo').dblclick();
    await expect
      .poll(
        () => test.notifications.some((n) => n.method === RpcNotification.RecorderStepReplaced),
        pollOptions,
      )
      .toBe(true);

    const { steps } = await stop();
    expect(steps.map(({ type }) => type)).toEqual(['navigate', 'click']);
    expect(steps[1]).toMatchObject({ doubleClick: true });
  });

  it('records actions inside an iframe with the frame that holds the element', async () => {
    await start();
    await page().frameLocator('#widget').getByRole('button', { name: 'Inside' }).click();
    await expect.poll(stepCount, pollOptions).toBe(2);

    const draft = await stop();
    expect(draft.warnings).toEqual([]);
    expect(draft.steps[1]).toMatchObject({
      type: 'click',
      target: {
        strategy: 'role',
        value: 'button',
        name: 'Inside',
        frames: ['iframe[id="widget"]'],
      },
    });
    expect(draft.steps.every((step) => stepSchema.safeParse(step).success)).toBe(true);
  });

  it('follows a tab the page opens and the way back when it closes', async () => {
    await start();
    const p = page();
    const [popup] = await Promise.all([
      p.context().waitForEvent('page'),
      p.getByRole('link', { name: 'Open popup' }).click(),
    ]);
    await expect.poll(stepCount, pollOptions).toBe(3);

    await popup.getByRole('button', { name: 'Close me' }).click();
    await expect.poll(stepCount, pollOptions).toBe(5);

    const { steps, warnings } = await stop();
    expect(warnings).toEqual([]);
    expect(
      steps.map((step) => (step.type === 'switchTab' ? `switchTab:${step.to}` : step.type)),
    ).toEqual(['navigate', 'click', 'switchTab:new', 'click', 'switchTab:previous']);
    expect(steps.every((step) => stepSchema.safeParse(step).success)).toBe(true);
  });

  it('keeps a picture of the page after each step and hands it to the saved workflow', async () => {
    await start();
    await page().getByRole('button', { name: 'Solo action' }).click();
    await expect.poll(stepCount, pollOptions).toBe(2);

    const draft = await stop();
    expect(draft.stepShots).toHaveLength(2);
    const shot = resultOf<StepShotResource>(
      await test.call(RpcMethod.RecorderStepShot, {
        recordingId: draft.recordingId,
        stepId: draft.steps[1]!.id,
      }),
    );
    expect(shot.dataBase64.length).toBeGreaterThan(100);

    const workflow = resultOf<WorkflowResource>(
      await test.call(RpcMethod.WorkflowsCreate, {
        environmentId: environment.id,
        name: 'With pictures',
        steps: draft.steps,
        recordingId: draft.recordingId,
      } as never),
    );
    expect(workflow.stepShots.sort()).toEqual(draft.steps.map(({ id }) => id).sort());
    // The picture now belongs to the workflow, and the recording's copy is gone.
    expect(
      resultOf<StepShotResource>(
        await test.call(RpcMethod.WorkflowsStepShot, {
          workflowId: workflow.id,
          stepId: draft.steps[1]!.id,
        }),
      ).dataBase64,
    ).toBe(shot.dataBase64);
    expect(
      errorOf(
        await test.call(RpcMethod.RecorderStepShot, {
          recordingId: draft.recordingId,
          stepId: draft.steps[1]!.id,
        }),
      ).data.key,
    ).toBe(ErrorCode.StepShotNotFound);

    // Deleting the workflow removes its pictures.
    await test.call(RpcMethod.WorkflowsDelete, { id: workflow.id });
    await expect
      .poll(() => existsSync(join(test.dataDir, 'step-shots', workflow.id)), pollOptions)
      .toBe(false);
  });

  it('rejects ids that could point outside the picture folders', async () => {
    const error = errorOf(
      await test.call(RpcMethod.RecorderStepShot, {
        recordingId: '..',
        stepId: 'x',
      }),
    );
    expect(error.data.key).toBe(ErrorCode.Validation);
  });

  it('records a navigation the user typed in the address bar', async () => {
    await start();
    await page().goto(`${baseUrl}about`);
    await expect.poll(stepCount, pollOptions).toBe(2);

    const { steps } = await stop();
    expect(steps[1]).toMatchObject({ type: 'navigate', url: '/about' });
  });

  it('refuses a second recording and a stop without recording', async () => {
    expect(errorOf(await test.call(RpcMethod.RecorderStop)).data.key).toBe(
      ErrorCode.RecorderNotRecording,
    );
    await start();
    expect(
      errorOf(await test.call(RpcMethod.RecorderStart, { environmentId: environment.id })).data.key,
    ).toBe(ErrorCode.RecorderBusy);
    await stop();
  });

  it('keeps the draft when the user closes the window, until it is collected', async () => {
    await start();
    await page().getByTestId('solo').click();
    await expect.poll(stepCount, pollOptions).toBe(2);

    await page().close();
    await expect.poll(() => recorder().state().status, pollOptions).toBe(RecorderStatus.Finished);
    expect(recorder().state().stepCount).toBe(2);

    const draft = await stop();
    expect(draft.steps).toHaveLength(2);
    expect(recorder().state().status).toBe(RecorderStatus.Idle);
  });
});
