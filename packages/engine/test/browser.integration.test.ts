import { existsSync } from 'node:fs';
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
  type BrowserStateResource,
  type EnvironmentResource,
  type ProjectResource,
} from '@vibetesting/contracts';
import { readChromiumVersion } from '../src/browser/browser-installer.ts';
import {
  createTestEngine,
  errorOf,
  resultOf,
  testBrowsersPath,
  type TestEngine,
} from './helpers.ts';

/**
 * Drives a real headless Chromium. Requires `pnpm engine:browser-install`
 * (or Playwright's Chromium in VIBETESTING_TEST_BROWSERS_PATH).
 */
const chromiumInstalled =
  existsSync(testBrowsersPath) &&
  (await import('node:fs'))
    .readdirSync(testBrowsersPath)
    .some((entry) => entry.startsWith('chromium-'));

describe.skipIf(!chromiumInstalled)('browser session (real Chromium)', () => {
  let server: Server;
  let baseUrl: string;
  let test: TestEngine;
  let environment: EnvironmentResource;
  const served: string[] = [];

  beforeAll(async () => {
    server = createServer((request, response) => {
      served.push(request.url ?? '');
      response.setHeader('content-type', 'text/html');
      response.end('<title>Fixture</title><a href="http://localhost.invalid/">out</a>');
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

  it('launches an isolated session on the base URL and closes it', async () => {
    const launched = resultOf<BrowserStateResource>(
      await test.call(RpcMethod.BrowserLaunch, { environmentId: environment.id }),
    );

    expect(launched).toMatchObject({
      status: BrowserStatus.Running,
      browserVersion: readChromiumVersion(),
      session: { environmentId: environment.id, startUrl: baseUrl },
    });
    expect(served).toContain('/');

    const busy = await test.call(RpcMethod.BrowserLaunch, { environmentId: environment.id });
    expect(errorOf(busy).data.key).toBe(ErrorCode.BrowserBusy);

    const closed = resultOf<BrowserStateResource>(await test.call(RpcMethod.BrowserClose));
    expect(closed).toMatchObject({ status: BrowserStatus.Idle, session: null });

    const statuses = test.notifications
      .filter(({ method }) => method === RpcNotification.BrowserStateChanged)
      .map(({ params }) => (params as BrowserStateResource).status);
    expect(statuses).toEqual([BrowserStatus.Launching, BrowserStatus.Running, BrowserStatus.Idle]);
    expect(test.audit.listByEntity('browser', 'chromium').map(({ action }) => action)).toEqual([
      LogAction.BrowserLaunched,
      LogAction.BrowserClosed,
    ]);
  });

  it('blocks top-level navigation outside the allowed domains', async () => {
    await test.call(RpcMethod.BrowserLaunch, { environmentId: environment.id });
    const session = (
      test.engine.services.browser as unknown as {
        active: { browser: Browser };
      }
    ).active;
    const page = session.browser.contexts()[0]!.pages()[0]!;

    await expect(page.goto('http://blocked.example.test/')).rejects.toThrow(
      /ERR_BLOCKED_BY_CLIENT/,
    );
    expect(test.logs.some((line) => line.includes('blocked.example.test'))).toBe(true);
    expect(
      test.notifications.filter(
        ({ method }) => method === RpcNotification.BrowserNavigationBlocked,
      ),
    ).toEqual([
      {
        method: RpcNotification.BrowserNavigationBlocked,
        params: {
          projectId: environment.projectId,
          environmentId: environment.id,
          environmentName: 'Local',
          host: 'blocked.example.test',
        },
      },
    ]);
  });

  it('applies allowlist edits to the session that is already open', async () => {
    await test.call(RpcMethod.BrowserLaunch, { environmentId: environment.id });
    const session = (
      test.engine.services.browser as unknown as {
        active: { browser: Browser };
      }
    ).active;
    const page = session.browser.contexts()[0]!.pages()[0]!;
    const blocked = /ERR_BLOCKED_BY_CLIENT/;

    await expect(page.goto('http://later.example.test/')).rejects.toThrow(blocked);

    await test.call(RpcMethod.EnvironmentsUpdate, {
      id: environment.id,
      allowedDomains: ['later.example.test'],
    });
    // The host does not exist, so the page fails for another reason: the guard let it through.
    await expect(page.goto('http://later.example.test/')).rejects.not.toThrow(blocked);

    await test.call(RpcMethod.EnvironmentsUpdate, {
      id: environment.id,
      allowedDomains: [],
      restrictNavigation: false,
    });
    await expect(page.goto('http://other.example.test/')).rejects.not.toThrow(blocked);
  });

  it('returns to idle when the user closes the browser window', async () => {
    await test.call(RpcMethod.BrowserLaunch, { environmentId: environment.id });
    const session = (
      test.engine.services.browser as unknown as {
        active: { browser: Browser };
      }
    ).active;
    await session.browser.contexts()[0]!.pages()[0]!.close();

    await expect
      .poll(
        async () => resultOf<BrowserStateResource>(await test.call(RpcMethod.BrowserStatus)).status,
      )
      .toBe(BrowserStatus.Idle);
  });

  it('refuses to close when nothing runs', async () => {
    expect(errorOf(await test.call(RpcMethod.BrowserClose)).data.key).toBe(
      ErrorCode.BrowserNotRunning,
    );
  });
});
