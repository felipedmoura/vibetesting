import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RpcMethod } from '@vibetesting/contracts';

const reads: string[] = [];
let active = 0;
let overlapped = false;
let failing = new Set<string>();

vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (_command: string, args: { method: string; params: { url: string } }) => {
    if (args.method !== RpcMethod.PagesInspect) return {};
    reads.push(args.params.url);
    active += 1;
    overlapped ||= active > 1;
    await new Promise((resolve) => setTimeout(resolve, 5));
    active -= 1;
    if (failing.has(args.params.url)) throw { code: 'browser_busy', message: 'busy' };
    return { url: args.params.url, title: args.params.url, forms: [], screenshot: null };
  },
}));

const { forgetPage, peekPage, prefetchPages, readPage, resetPageInspections } =
  await import('../src/lib/page-inspections.ts');

beforeEach(() => {
  Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
});

afterEach(() => {
  resetPageInspections();
  reads.length = 0;
  active = 0;
  overlapped = false;
  failing = new Set();
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

describe('page inspections', () => {
  it('reads a page once, however many times it is asked for', async () => {
    const [a, b] = await Promise.all([readPage('e', '/login'), readPage('e', '/login')]);
    expect(a).toBe(b);
    await readPage('e', '/login');
    expect(reads).toEqual(['/login']);
    expect(peekPage('e', '/login')).toBe(a);
  });

  it('reads again after the page is forgotten', async () => {
    await readPage('e', '/login');
    forgetPage('e', '/login');
    expect(peekPage('e', '/login')).toBeUndefined();
    await readPage('e', '/login');
    expect(reads).toEqual(['/login', '/login']);
  });

  it('never runs two reads at once and lets the user jump ahead of background ones', async () => {
    prefetchPages('e', ['/a', '/b', '/c']);
    await readPage('e', '/wanted');
    await vi.waitFor(() => expect(peekPage('e', '/c')).toBeDefined());
    expect(overlapped).toBe(false);
    // /a was already running; the user's page goes before the other background reads.
    expect(reads.indexOf('/wanted')).toBeLessThan(reads.indexOf('/b'));
  });

  it('skips known pages, limits the head start and ignores failures', async () => {
    await readPage('e', '/known');
    failing = new Set(['/broken']);
    prefetchPages('e', ['/known', '/broken', '/1', '/2', '/3', '/4']);
    await vi.waitFor(() => expect(reads).toHaveLength(5));
    expect(reads).toEqual(['/known', '/broken', '/1', '/2', '/3']);
    expect(peekPage('e', '/broken')).toBeUndefined();
  });

  it('keeps the cache small', async () => {
    for (let i = 0; i < 14; i += 1) await readPage('e', `/p${i}`);
    expect(peekPage('e', '/p0')).toBeUndefined();
    expect(peekPage('e', '/p13')).toBeDefined();
  });
});
