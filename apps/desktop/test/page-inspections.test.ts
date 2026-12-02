import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RpcMethod } from '@vibetesting/contracts';

const calls: string[] = [];
let stored = new Set<string>();

vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (_command: string, args: { method: string; params: { url: string } }) => {
    calls.push(`${args.method} ${args.params.url}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
    const reading = { url: args.params.url, title: args.params.url, forms: [], screenshot: null };
    if (args.method === RpcMethod.PagesSnapshot) {
      return stored.has(args.params.url) ? reading : null;
    }
    return reading;
  },
}));

const { loadPage, peekPage, rereadPage, resetPageInspections } =
  await import('../src/lib/page-inspections.ts');

beforeEach(() => {
  Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
});

afterEach(() => {
  resetPageInspections();
  calls.length = 0;
  stored = new Set();
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

describe('page inspections', () => {
  it('uses the stored reading and opens no browser', async () => {
    stored.add('/login');
    await loadPage('e', '/login');
    expect(calls).toEqual(['pages.snapshot /login']);
  });

  it('reads a page that was never read, once, however many times it is asked for', async () => {
    const [a, b] = await Promise.all([loadPage('e', '/new'), loadPage('e', '/new')]);
    expect(a).toBe(b);
    await loadPage('e', '/new');
    expect(calls).toEqual(['pages.snapshot /new', 'pages.inspect /new']);
    expect(peekPage('e', '/new')).toBe(a);
  });

  it('opens the browser again on request, even when a reading is stored', async () => {
    stored.add('/login');
    await loadPage('e', '/login');
    await rereadPage('e', '/login');
    expect(calls).toEqual(['pages.snapshot /login', 'pages.inspect /login']);
  });

  it('keeps the memory small', async () => {
    stored = new Set(Array.from({ length: 14 }, (_, i) => `/p${i}`));
    for (let i = 0; i < 14; i += 1) await loadPage('e', `/p${i}`);
    expect(peekPage('e', '/p0')).toBeUndefined();
    expect(peekPage('e', '/p13')).toBeDefined();
  });
});
