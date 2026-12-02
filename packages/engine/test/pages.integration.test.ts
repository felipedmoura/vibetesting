import { existsSync, readdirSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  BrowserStatus,
  ErrorCode,
  PageFieldKind,
  RpcMethod,
  type BrowserStateResource,
  type EnvironmentResource,
  type PageInspectionResource,
  type ProjectResource,
} from '@vibetesting/contracts';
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

const loginHtml = `<!doctype html><title>Sign in</title>
<form action="/done">
  <label for="email">Email</label><input id="email" name="email" type="email" required>
  <label for="pw">Password</label><input id="pw" name="password" type="password">
  <label for="plan">Plan</label>
  <select id="plan" name="plan"><option value="">Choose</option><option value="pro">Pro plan</option><option value="free">Free</option></select>
  <label><input type="checkbox" name="remember"> Remember me</label>
  <input type="hidden" name="csrf" value="x">
  <button type="submit">Sign in</button>
</form>
<input name="q" placeholder="Search the site" type="search">`;

describe.skipIf(!chromiumInstalled)('page inspection (real Chromium)', () => {
  let server: Server;
  let baseUrl: string;
  let test: TestEngine;
  let environment: EnvironmentResource;

  beforeAll(async () => {
    server = createServer((request, response) => {
      response.setHeader('content-type', 'text/html');
      const path = (request.url ?? '/').split('?')[0];
      response.end(path === '/login' ? loginHtml : '<title>Home</title><h1>Home</h1>');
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

  const inspect = async (url: string) =>
    resultOf<PageInspectionResource>(
      await test.call(RpcMethod.PagesInspect, { environmentId: environment.id, url }),
    );

  it('keeps what it read so the page can be shown without a browser', async () => {
    const snapshot = async (url: string) =>
      resultOf<PageInspectionResource | null>(
        await test.call(RpcMethod.PagesSnapshot, { environmentId: environment.id, url }),
      );
    expect(await snapshot('/login')).toBeNull();

    const read = await inspect('/login');
    // The same page under its absolute address is the same snapshot.
    expect(await snapshot(`${baseUrl}login#top`)).toEqual(read);
    expect(await snapshot('/other')).toBeNull();
  });

  it('lists the visible controls of a page with verified locators and proposed names', async () => {
    const inspection = await inspect('/login');

    expect(inspection.title).toBe('Sign in');
    expect(inspection.forms.map(({ inForm }) => inForm)).toEqual([false, true]);

    const outside = inspection.forms.find(({ inForm }) => !inForm)!;
    const form = inspection.forms.find(({ inForm }) => inForm)!;
    expect(form.fields.map(({ kind }) => kind)).toEqual([
      PageFieldKind.Email,
      PageFieldKind.Password,
      PageFieldKind.Select,
      PageFieldKind.Checkbox,
    ]);
    expect(form.fields.map(({ suggestedName }) => suggestedName)).toEqual([
      'EMAIL',
      'PASSWORD',
      'PLAN',
      'REMEMBER',
    ]);
    expect(form.fields[0]).toMatchObject({
      label: 'Email',
      required: true,
      locator: { strategy: 'role', value: 'textbox', name: 'Email' },
    });
    expect(form.fields[1]).toMatchObject({ locator: { strategy: 'label', value: 'Password' } });
    expect(form.fields[2]!.options).toEqual(['Pro plan', 'Free']);
    // Every control is pointed out on the screenshot.
    expect(inspection.screenshot?.data.length).toBeGreaterThan(100);
    for (const { box } of [...form.fields, ...outside.fields]) {
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(1);
    }
    expect(outside.fields[0]).toMatchObject({
      kind: PageFieldKind.Search,
      label: 'Search the site',
    });
  });

  it('closes its browser session when done', async () => {
    await inspect('/login');
    const state = resultOf<BrowserStateResource>(await test.call(RpcMethod.BrowserStatus));
    expect(state.status).toBe(BrowserStatus.Idle);
  });

  it('returns an empty list for a page without forms', async () => {
    expect((await inspect('/')).forms).toEqual([]);
  });

  it('refuses while another browser session is open', async () => {
    await test.call(RpcMethod.BrowserLaunch, { environmentId: environment.id });
    const response = await test.call(RpcMethod.PagesInspect, {
      environmentId: environment.id,
      url: '/login',
    });
    expect(errorOf(response).data.key).toBe(ErrorCode.BrowserBusy);
  });

  it('reports a page that cannot be opened', async () => {
    const response = await test.call(RpcMethod.PagesInspect, {
      environmentId: environment.id,
      url: 'http://blocked.example.test/',
    });
    expect(errorOf(response).data.key).toBe(ErrorCode.PageInspectFailed);
  });
});
