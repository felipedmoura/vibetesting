import { RpcMethod, type PageInspectionResource } from '@vibetesting/contracts';
import { engineRequest } from './engine-client.ts';

/**
 * Reads of a page's form fields, served from memory when possible.
 *
 * Reading a page opens a hidden browser, and the engine allows one browser at a
 * time, so every read goes through one queue: a read the user asked for jumps
 * ahead of background ones, and the same page is never read twice at once.
 * Results are kept briefly in memory only (never persisted) and the cache is
 * small, since each entry holds a screenshot.
 */

const MAX_ENTRIES = 12;
const TTL_MS = 5 * 60_000;
/** Background reads started per request: enough to cover the next pages, not the whole workflow. */
const MAX_PREFETCH = 4;

interface Entry {
  value: PageInspectionResource;
  at: number;
}

interface Job {
  key: string;
  environmentId: string;
  url: string;
  settle: (result: { value: PageInspectionResource } | { error: unknown }) => void;
}

const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<PageInspectionResource>>();
const queue: Job[] = [];
let running = false;

const keyOf = (environmentId: string, url: string) => `${environmentId}\n${url}`;

/** What is already known about a page, without reading it. */
export function peekPage(environmentId: string, url: string): PageInspectionResource | undefined {
  const key = keyOf(environmentId, url);
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (Date.now() - entry.at > TTL_MS) {
    cache.delete(key);
    return undefined;
  }
  return entry.value;
}

/** Drops a page so the next read looks at it again ("Read again"). */
export function forgetPage(environmentId: string, url: string): void {
  cache.delete(keyOf(environmentId, url));
}

/** Reads a page for the user: from memory, from a read already under way, or now. */
export function readPage(environmentId: string, url: string): Promise<PageInspectionResource> {
  const cached = peekPage(environmentId, url);
  if (cached) return Promise.resolve(cached);
  return enqueue(environmentId, url, 'front');
}

/**
 * Warms the cache for pages the user is likely to open next. Failures are
 * ignored (a browser that is busy with a recording or a run simply means no head
 * start), and nothing is read for pages already known.
 */
export function prefetchPages(environmentId: string, urls: readonly string[]): void {
  const wanted = [...new Set(urls)]
    .filter((url) => !peekPage(environmentId, url) && !inflight.has(keyOf(environmentId, url)))
    .slice(0, MAX_PREFETCH);
  for (const url of wanted) {
    enqueue(environmentId, url, 'back').catch(() => undefined);
  }
}

function enqueue(
  environmentId: string,
  url: string,
  where: 'front' | 'back',
): Promise<PageInspectionResource> {
  const key = keyOf(environmentId, url);
  const existing = inflight.get(key);
  if (existing) {
    if (where === 'front') promote(key);
    return existing;
  }

  const promise = new Promise<PageInspectionResource>((resolve, reject) => {
    const job: Job = {
      key,
      environmentId,
      url,
      settle: (result) => ('value' in result ? resolve(result.value) : reject(result.error)),
    };
    if (where === 'front') queue.unshift(job);
    else queue.push(job);
  });
  inflight.set(key, promise);
  void pump();
  return promise;
}

/** A background read the user now needs moves to the head of the line. */
function promote(key: string): void {
  const at = queue.findIndex((job) => job.key === key);
  const [job] = at > 0 ? queue.splice(at, 1) : [];
  if (job) queue.unshift(job);
}

async function pump(): Promise<void> {
  if (running) return;
  running = true;
  try {
    for (let job = queue.shift(); job; job = queue.shift()) {
      try {
        const value = await engineRequest(RpcMethod.PagesInspect, {
          environmentId: job.environmentId,
          url: job.url,
        });
        remember(job.key, value);
        job.settle({ value });
      } catch (error) {
        job.settle({ error });
      } finally {
        inflight.delete(job.key);
      }
    }
  } finally {
    running = false;
  }
}

function remember(key: string, value: PageInspectionResource): void {
  cache.delete(key);
  cache.set(key, { value, at: Date.now() });
  // Maps iterate in insertion order, so the first key is the least recently stored.
  for (const oldest of cache.keys()) {
    if (cache.size <= MAX_ENTRIES) break;
    cache.delete(oldest);
  }
}

/** For tests: forget everything. */
export function resetPageInspections(): void {
  cache.clear();
  inflight.clear();
  queue.length = 0;
}
