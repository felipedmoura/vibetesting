import { existsSync, readdirSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Browser, Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RunErrorKey, RunStatus, RunStepStatus } from '@vibetesting/contracts';
import { stepSchema, type Step, type Workflow } from '@vibetesting/workflow-schema';
import { runWorkflow, resolveLocator, type StepContext } from '../src/index.ts';

const browsersPath =
  process.env.VIBETESTING_TEST_BROWSERS_PATH ?? join(homedir(), '.cache', 'ms-playwright');
const chromiumInstalled =
  existsSync(browsersPath) &&
  readdirSync(browsersPath).some((name) => name.startsWith('chromium-'));

const fixtureHtml = `<!doctype html><title>Fixture</title>
<h1>Welcome</h1>
<form action="/done" method="get">
  <label for="email">Email</label><input id="email" name="email" type="text">
  <label for="pw">Password</label><input id="pw" name="pw" type="password">
  <label for="plan">Plan</label>
  <select id="plan" name="plan"><option value="">Choose</option><option value="pro">Pro plan</option></select>
  <label><input type="checkbox" name="terms"> Accept terms</label>
  <button type="submit">Sign in</button>
</form>
<button>Delete</button><button>Delete</button>
<button id="slow" onclick="setTimeout(() => document.title = 'clicked', 50)">Slow</button>`;

const uuid = (n: number) => `0b6f1a52-3c2d-4e8f-9a1b-${String(n).padStart(12, '0')}`;
const role = (value: string, name?: string, fallbacks: unknown[] = []) => ({
  strategy: 'role',
  value,
  ...(name === undefined ? {} : { name }),
  fallbacks,
});

describe.skipIf(!chromiumInstalled)('workflow runner (real Chromium)', () => {
  let server: Server;
  let baseUrl: string;
  let browser: Browser;
  let page: Page;
  const variables: Record<string, string> = { PASSWORD: 'hunter2' };

  beforeAll(async () => {
    server = createServer((request, response) => {
      response.setHeader('content-type', 'text/html');
      const path = (request.url ?? '/').split('?')[0];
      response.end(path === '/' ? fixtureHtml : `<title>${path}</title><h1>${path}</h1>`);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
    process.env.PLAYWRIGHT_BROWSERS_PATH = browsersPath;
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ headless: true, channel: 'chromium' });
  });

  afterAll(async () => {
    await browser.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(async () => {
    page = await (await browser.newContext()).newPage();
  });

  afterEach(() => page.context().close());

  const context = (overrides: Partial<StepContext> = {}): StepContext => ({
    page,
    baseUrl,
    resolveVariable: (name) => Promise.resolve(variables[name]),
    timeoutMs: 4000,
    ...overrides,
  });

  const workflow = (steps: unknown[]): Workflow => ({
    schemaVersion: 1,
    id: uuid(1),
    name: 'Test',
    environmentId: uuid(2),
    steps: steps.map((step, index) =>
      stepSchema.parse({ id: uuid(100 + index), ...(step as object) }),
    ),
  });

  it('replays a recorded form flow end to end', async () => {
    const outcome = await runWorkflow(
      workflow([
        { type: 'navigate', url: '/' },
        {
          type: 'fill',
          target: role('textbox', 'Email', [{ strategy: 'css', value: '#email' }]),
          value: { kind: 'text', text: 'ana@example.com' },
        },
        { type: 'select', target: role('combobox', 'Plan'), option: { by: 'value', value: 'pro' } },
        {
          type: 'fill',
          target: { strategy: 'label', value: 'Password', fallbacks: [] },
          value: { kind: 'variable', name: 'PASSWORD' },
        },
        { type: 'check', target: role('checkbox', 'Accept terms'), checked: true },
        { type: 'click', target: role('button', 'Sign in') },
        { type: 'waitFor', condition: { kind: 'url', contains: '/done' } },
      ]),
      context(),
    );

    expect(outcome.status).toBe(RunStatus.Passed);
    expect(outcome.steps.map(({ status }) => status)).toEqual(Array(7).fill(RunStepStatus.Passed));
    expect(page.url()).toContain('/done');
    expect(page.url()).toContain('email=ana%40example.com');
    expect(page.url()).toContain('plan=pro');
    expect(page.url()).toContain('pw=hunter2');
    expect(page.url()).toContain('terms=on');
  });

  it('uses a fallback locator when the preferred one no longer matches', async () => {
    const outcome = await runWorkflow(
      workflow([
        { type: 'navigate', url: '/' },
        {
          type: 'click',
          target: role('button', 'Log in (old label)', [
            { strategy: 'css', value: 'button[type=submit]' },
          ]),
        },
      ]),
      context(),
    );
    expect(outcome.status).toBe(RunStatus.Passed);
    expect(outcome.steps[1]).toMatchObject({ status: RunStepStatus.Passed, usedFallback: true });
    expect(page.url()).toContain('/done');
  });

  it('fails with a specific key, skips the rest and captures evidence', async () => {
    const failures: number[] = [];
    const outcome = await runWorkflow(
      workflow([
        { type: 'navigate', url: '/' },
        { type: 'click', target: role('button', 'Does not exist') },
        { type: 'click', target: role('button', 'Sign in') },
      ]),
      context(),
      {
        onStepFailed: (_step, position) => {
          failures.push(position);
          return Promise.resolve('evidence/1.png');
        },
      },
    );

    expect(outcome.status).toBe(RunStatus.Failed);
    expect(outcome.steps.map(({ status }) => status)).toEqual([
      RunStepStatus.Passed,
      RunStepStatus.Failed,
      RunStepStatus.Skipped,
    ]);
    expect(outcome.steps[1]).toMatchObject({
      errorKey: RunErrorKey.LocatorNotFound,
      evidencePath: 'evidence/1.png',
    });
    expect(failures).toEqual([1]);
    expect(page.url()).not.toContain('/done');
  });

  it('refuses to guess between several matching elements', async () => {
    const outcome = await runWorkflow(
      workflow([
        { type: 'navigate', url: '/' },
        { type: 'click', target: role('button', 'Delete') },
      ]),
      context(),
    );
    expect(outcome.steps[1]).toMatchObject({ errorKey: RunErrorKey.LocatorAmbiguous });
  });

  it('fails when a variable has no value, without typing anything', async () => {
    const outcome = await runWorkflow(
      workflow([
        { type: 'navigate', url: '/' },
        {
          type: 'fill',
          target: role('textbox', 'Email'),
          value: { kind: 'variable', name: 'NOPE' },
        },
      ]),
      context(),
    );
    expect(outcome.steps[1]).toMatchObject({ errorKey: RunErrorKey.VariableMissing });
    expect(await page.locator('#email').inputValue()).toBe('');
  });

  it('skips disabled steps without failing', async () => {
    const outcome = await runWorkflow(
      workflow([
        { type: 'navigate', url: '/' },
        { type: 'click', enabled: false, target: role('button', 'Sign in') },
      ]),
      context(),
    );
    expect(outcome.status).toBe(RunStatus.Passed);
    expect(outcome.steps[1]?.status).toBe(RunStepStatus.Skipped);
    expect(page.url()).not.toContain('/done');
  });

  it('cancels promptly, even in the middle of a long step', async () => {
    const controller = new AbortController();
    const started = Date.now();
    const run = runWorkflow(
      workflow([
        { type: 'navigate', url: '/' },
        { type: 'waitFor', condition: { kind: 'delay', ms: 20_000 } },
        { type: 'click', target: role('button', 'Sign in') },
      ]),
      context({ timeoutMs: 30_000 }),
      {
        signal: controller.signal,
        onStepStarted: (_s, position) =>
          position === 1 && setTimeout(() => controller.abort(), 200),
      },
    );
    const outcome = await run;

    expect(Date.now() - started).toBeLessThan(10_000);
    expect(outcome.status).toBe(RunStatus.Cancelled);
    expect(outcome.steps.map(({ status }) => status)).toEqual([
      RunStepStatus.Passed,
      RunStepStatus.Skipped,
      RunStepStatus.Skipped,
    ]);
    expect(page.url()).not.toContain('/done');
  });

  it('reports a timeout on a long wait as a step timeout', async () => {
    const outcome = await runWorkflow(
      workflow([
        { type: 'navigate', url: '/' },
        { type: 'waitFor', condition: { kind: 'url', contains: '/never' } },
      ]),
      context({ timeoutMs: 400 }),
    );
    expect(outcome.steps[1]).toMatchObject({ errorKey: RunErrorKey.StepTimeout });
  });

  it('resolves a target that appears late within the timeout', async () => {
    await page.goto(baseUrl);
    await page.evaluate(
      `setTimeout(() => {
        const button = document.createElement('button');
        button.textContent = 'Late';
        document.body.append(button);
      }, 400)`,
    );
    const resolved = await resolveLocator(
      page,
      { strategy: 'role', value: 'button', name: 'Late', fallbacks: [] },
      3000,
    );
    expect(resolved.usedFallback).toBe(false);
    expect(await resolved.locator.textContent()).toBe('Late');
  });

  it('presses keys, hovers and double clicks through the DSL', async () => {
    const steps: Step[] = workflow([
      { type: 'navigate', url: baseUrl },
      { type: 'hover', target: role('button', 'Slow') },
      { type: 'click', doubleClick: true, target: role('button', 'Slow') },
      { type: 'fill', target: role('textbox', 'Email'), value: { kind: 'text', text: 'x' } },
      { type: 'press', key: 'Enter', target: role('textbox', 'Email') },
      { type: 'waitFor', condition: { kind: 'visible', target: role('heading', '/done') } },
    ]).steps;
    const outcome = await runWorkflow(
      { schemaVersion: 1, id: uuid(1), name: 'x', environmentId: uuid(2), steps },
      context(),
    );
    expect(outcome.steps.map(({ status }) => status)).toEqual(Array(6).fill(RunStepStatus.Passed));
    expect(page.url()).toContain('/done');
  });

  describe('assertions', () => {
    const run = (check: unknown, extra: unknown[] = []) =>
      runWorkflow(
        workflow([{ type: 'navigate', url: '/' }, ...extra, { type: 'assert', check }]),
        context({ timeoutMs: 500 }),
      );
    const last = (outcome: Awaited<ReturnType<typeof run>>) => outcome.steps.at(-1);

    it('passes every kind of check against the page', async () => {
      const heading = { strategy: 'role', value: 'heading', name: 'Welcome', fallbacks: [] };
      for (const check of [
        { kind: 'visible', target: heading },
        { kind: 'hidden', target: { strategy: 'text', value: 'Nowhere', fallbacks: [] } },
        {
          kind: 'text',
          target: heading,
          match: 'equals',
          expected: { kind: 'text', text: 'Welcome' },
        },
        {
          kind: 'text',
          target: heading,
          match: 'contains',
          expected: { kind: 'text', text: 'elco' },
        },
        { kind: 'count', target: role('button', 'Delete'), comparison: 'equals', n: 2 },
        { kind: 'count', target: role('button', 'Delete'), comparison: 'atLeast', n: 1 },
        { kind: 'url', contains: '127.0.0.1' },
        { kind: 'title', contains: 'Fixture' },
      ]) {
        const outcome = await run(check);
        expect(last(outcome)?.status, JSON.stringify(check)).toBe(RunStepStatus.Passed);
      }
    });

    it('checks a field value, with the expected text coming from a variable', async () => {
      const email = { strategy: 'label', value: 'Email', fallbacks: [] };
      const outcome = await run(
        { kind: 'value', target: email, expected: { kind: 'variable', name: 'PASSWORD' } },
        [{ type: 'fill', target: email, value: { kind: 'variable', name: 'PASSWORD' } }],
      );
      expect(last(outcome)?.status).toBe(RunStepStatus.Passed);
    });

    it('waits for the page to change before deciding', async () => {
      const outcome = await runWorkflow(
        workflow([
          { type: 'navigate', url: '/' },
          { type: 'click', target: role('button', 'Slow') },
          { type: 'assert', check: { kind: 'title', contains: 'clicked' } },
        ]),
        context(),
      );
      expect(outcome.status).toBe(RunStatus.Passed);
    });

    it('fails with what was expected and what was found', async () => {
      const heading = { strategy: 'role', value: 'heading', name: 'Welcome', fallbacks: [] };
      const outcome = await run({
        kind: 'text',
        target: heading,
        match: 'equals',
        expected: { kind: 'text', text: 'Goodbye' },
      });
      expect(outcome.status).toBe(RunStatus.Failed);
      expect(last(outcome)).toMatchObject({
        status: RunStepStatus.Failed,
        errorKey: RunErrorKey.AssertionFailed,
        detail: { expected: 'equals "Goodbye"', actual: '"Welcome"' },
      });
    });

    it('reports missing elements and counts without guessing', async () => {
      const missing = { strategy: 'text', value: 'Nowhere', fallbacks: [] };
      expect(last(await run({ kind: 'visible', target: missing }))?.detail).toEqual({
        expected: 'visible',
        actual: 'not visible or missing',
      });
      expect(
        last(
          await run({
            kind: 'count',
            target: role('button', 'Delete'),
            comparison: 'equals',
            n: 3,
          }),
        )?.detail,
      ).toEqual({ expected: 'exactly 3', actual: '2' });
    });

    it('never writes a variable value into the failure detail', async () => {
      const email = { strategy: 'label', value: 'Email', fallbacks: [] };
      const outcome = await run(
        {
          kind: 'text',
          target: role('heading', 'Welcome'),
          match: 'contains',
          expected: { kind: 'variable', name: 'PASSWORD' },
        },
        [{ type: 'fill', target: email, value: { kind: 'text', text: 'x' } }],
      );
      const detail = JSON.stringify(last(outcome)?.detail);
      expect(detail).toContain('$PASSWORD');
      expect(detail).not.toContain('hunter2');
    });

    it('fails with a missing-variable error when the expected variable is unset', async () => {
      const outcome = await run({
        kind: 'text',
        target: role('heading', 'Welcome'),
        match: 'contains',
        expected: { kind: 'variable', name: 'NOPE' },
      });
      expect(last(outcome)?.errorKey).toBe(RunErrorKey.VariableMissing);
    });
  });
});
