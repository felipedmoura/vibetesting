// Drives the real desktop UI (Vite) in Chromium with a real engine behind it.
//
// The UI only talks to the shell through Tauri's `invoke`/`listen`. Here a small shim stands in for
// the Tauri webview and relays `engine_request` to an engine running in this process, so every
// pixel on screen comes from the real UI and real engine data. Nothing in the product is mocked.
import './env.ts';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  chromium,
  type Browser,
  type BrowserContext,
  type Page,
} from '../../packages/engine/node_modules/playwright-core/index.mjs';
import { RpcMethod, type RpcResponseMessage } from '../../packages/contracts/src/index.ts';
import { Database } from '../../packages/storage/src/index.ts';
import { createEngine, type Engine } from '../../packages/engine/src/engine.ts';
import { createLogger } from '../../packages/engine/src/logger.ts';
import type { ShellClient } from '../../packages/engine/src/rpc/shell-client.ts';
import { createDemoServer } from '../../examples/demo/server.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const uiPort = 14210;

/** Starts `vite` for apps/desktop and resolves when it answers. */
export async function startUi(): Promise<ChildProcess> {
  const vite = join(root, 'apps', 'desktop', 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(process.execPath, [vite, '--port', String(uiPort), '--strictPort'], {
    cwd: join(root, 'apps', 'desktop'),
    stdio: 'ignore',
  });
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      if ((await fetch(`http://localhost:${uiPort}/`)).ok) return child;
    } catch {
      /* not up yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  child.kill();
  throw new Error('Vite did not start');
}

/** The Tauri surface the UI uses, backed by `window.__vt*` bindings exposed by Playwright. */
const tauriShim = `
(() => {
  const callbacks = new Map();
  const listeners = [];
  let nextCallback = 1;
  let nextListener = 1;
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main', windowLabel: 'main' } },
    transformCallback(callback) {
      const id = nextCallback++;
      callbacks.set(id, callback);
      return id;
    },
    unregisterCallback(id) { callbacks.delete(id); },
    convertFileSrc: (path) => path,
    async invoke(command, args) {
      if (command === 'plugin:event|listen') {
        const eventId = nextListener++;
        listeners.push({ event: args.event, handler: args.handler, eventId });
        return eventId;
      }
      if (command === 'plugin:event|unlisten') return null;
      return window.__vtInvoke(command, JSON.stringify(args ?? {})).then((raw) => {
        const reply = JSON.parse(raw);
        if (reply.error !== undefined) throw reply.error;
        return reply.result;
      });
    },
  };
  window.__vtEmit = (event, payload) => {
    for (const listener of listeners) {
      if (listener.event === event) callbacks.get(listener.handler)?.({ event, id: listener.eventId, payload });
    }
  };
})();
`;

/** The full Chromium the app downloads (the same one the engine drives). */
function findChromium(browsersPath: string): string {
  const folder = readdirSync(browsersPath).find((entry) => /^chromium-[0-9]+$/.test(entry));
  if (!folder) throw new Error(`No Chromium in ${browsersPath}; run pnpm engine:browser-install`);
  const candidates = (
    [
      ['chrome-win64', 'chrome.exe'],
      ['chrome-win', 'chrome.exe'],
      ['chrome-linux64', 'chrome'],
      ['chrome-linux', 'chrome'],
      [
        'chrome-mac-arm64',
        'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
      ],
      ['chrome-mac-x64', 'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'],
    ] as const
  ).map(([dir, exe]) => join(browsersPath, folder, dir, exe));
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) throw new Error(`Chromium executable not found in ${join(browsersPath, folder)}`);
  return found;
}

export interface Harness {
  engine: Engine;
  dataDir: string;
  page: Page;
  baseUrl: string;
  call<T>(method: RpcMethod, params?: object): Promise<T>;
  /** Puts a secret value in the stand-in keychain, like the shell's `secret_store`. */
  storeSecret(ref: string, value: string): void;
  close(): Promise<void>;
}

export async function startHarness(options: {
  browsersPath: string;
  demoLang: string;
  demoPort?: number;
  viewport?: { width: number; height: number };
}): Promise<Harness> {
  const dataDir = mkdtempSync(join(tmpdir(), 'vibetesting-shots-'));
  const database = Database.open(join(dataDir, 'vibetesting.sqlite'));

  // Stand-in for the OS keychain: it lives only in this process.
  const keychain = new Map<string, string>();
  const shell: ShellClient = {
    request: (method, params) => {
      const { refs } = params as { refs: string[] };
      const values: Record<string, string | null> = {};
      for (const ref of refs) values[ref] = keychain.get(ref) ?? null;
      return Promise.resolve({ values }) as never;
    },
  };

  // Assigned after the engine is created, which already refers to it.
  // eslint-disable-next-line prefer-const
  let page: Page | undefined;
  const engine = createEngine({
    database,
    notifier: {
      notify: (method, params) => {
        void page
          ?.evaluate(
            ([m, p]) =>
              (window as unknown as { __vtEmit(e: string, v: unknown): void }).__vtEmit(
                'engine://notification',
                { method: m, params: p },
              ),
            [method, params] as const,
          )
          .catch(() => undefined);
      },
    },
    logger: createLogger(() => undefined),
    dataDir,
    shell,
    browser: { browsersPath: options.browsersPath, headless: true },
  });

  let nextId = 1;
  const call = async <T>(method: RpcMethod, params: object = {}): Promise<T> => {
    const response: RpcResponseMessage = await engine.dispatcher.dispatch({
      jsonrpc: '2.0',
      id: nextId++,
      method,
      params,
    } as never);
    if ('error' in response) throw new Error(`${method}: ${JSON.stringify(response.error)}`);
    return response.result as T;
  };

  const demo: Server = createDemoServer(options.demoLang);
  await new Promise<void>((resolve) => demo.listen(options.demoPort ?? 0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${(demo.address() as AddressInfo).port}/`;

  const browser: Browser = await chromium.launch({
    executablePath: findChromium(options.browsersPath),
  });
  const context: BrowserContext = await browser.newContext({
    viewport: options.viewport ?? { width: 1320, height: 960 },
    deviceScaleFactor: 2,
    locale: options.demoLang,
    colorScheme: 'light',
  });
  page = await context.newPage();
  await page.exposeFunction('__vtInvoke', async (command: string, raw: string) => {
    const args = JSON.parse(raw) as Record<string, unknown>;
    try {
      switch (command) {
        case 'engine_request':
          return JSON.stringify({
            result: await engineRequest(args.method as RpcMethod, (args.params ?? {}) as object),
          });
        case 'engine_status':
          return JSON.stringify({ result: { running: true } });
        case 'secret_store':
          keychain.set(args.secretRef as string, args.value as string);
          return JSON.stringify({ result: null });
        case 'secret_exists':
          return JSON.stringify({ result: keychain.has(args.secretRef as string) });
        default:
          return JSON.stringify({
            error: { message: `Unsupported command ${command}`, data: { key: 'errors.internal' } },
          });
      }
    } catch (error) {
      return JSON.stringify({ error });
    }
  });
  async function engineRequest(method: RpcMethod, params: object): Promise<unknown> {
    const response = await engine.dispatcher.dispatch({
      jsonrpc: '2.0',
      id: nextId++,
      method,
      params: method === RpcMethod.RunsStart ? { ...params, headless: true } : params,
    } as never);
    if ('error' in response) throw response.error;
    return response.result;
  }
  await page.addInitScript(tauriShim);

  return {
    engine,
    dataDir,
    page,
    baseUrl,
    call,
    storeSecret: (ref, value) => void keychain.set(ref, value),
    close: async () => {
      await browser.close();
      await new Promise<void>((resolve) => demo.close(() => resolve()));
      await engine.shutdown();
      database.close();
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
}
