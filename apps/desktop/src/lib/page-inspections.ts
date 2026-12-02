import { RpcMethod, type PageInspectionResource } from '@vibetesting/contracts';
import { engineRequest } from './engine-client.ts';

/**
 * Readings of a page's form fields.
 *
 * The engine keeps the last reading of every page (each run refreshes it), so
 * showing a page is normally a database lookup: no browser, no waiting. Only a
 * page that was never read, or an explicit "read again", opens a hidden browser.
 * A small in-memory copy makes reopening a page in the same session instant.
 */

const MAX_ENTRIES = 12;
const MEMORY_TTL_MS = 2 * 60_000;

interface Entry {
  value: PageInspectionResource;
  at: number;
}

const memory = new Map<string, Entry>();
const loading = new Map<string, Promise<PageInspectionResource>>();
const reading = new Map<string, Promise<PageInspectionResource>>();

const keyOf = (environmentId: string, url: string) => `${environmentId}\n${url}`;

/** What is already in memory for a page, without asking the engine. */
export function peekPage(environmentId: string, url: string): PageInspectionResource | undefined {
  const key = keyOf(environmentId, url);
  const entry = memory.get(key);
  if (!entry) return undefined;
  if (Date.now() - entry.at > MEMORY_TTL_MS) {
    memory.delete(key);
    return undefined;
  }
  return entry.value;
}

/** The stored reading, or a first reading when the page was never read. */
export function loadPage(environmentId: string, url: string): Promise<PageInspectionResource> {
  const cached = peekPage(environmentId, url);
  if (cached) return Promise.resolve(cached);
  return shared(loading, environmentId, url, async () => {
    const stored = await engineRequest(RpcMethod.PagesSnapshot, { environmentId, url });
    return stored ?? (await inspect(environmentId, url));
  });
}

/** Opens the page in the hidden browser and stores what it finds. */
export function rereadPage(environmentId: string, url: string): Promise<PageInspectionResource> {
  return shared(reading, environmentId, url, () => inspect(environmentId, url));
}

async function inspect(environmentId: string, url: string): Promise<PageInspectionResource> {
  return engineRequest(RpcMethod.PagesInspect, { environmentId, url });
}

/**
 * Runs `work` once per page at a time and remembers its result. Sharing matters
 * because the engine allows a single browser: a repeated mount (React StrictMode
 * in development) must not start a second read that would be refused as busy.
 */
function shared(
  inflight: Map<string, Promise<PageInspectionResource>>,
  environmentId: string,
  url: string,
  work: () => Promise<PageInspectionResource>,
): Promise<PageInspectionResource> {
  const key = keyOf(environmentId, url);
  const pending = inflight.get(key);
  if (pending) return pending;

  const started = work().then((value) => {
    remember(key, value);
    return value;
  });
  inflight.set(key, started);
  const done = () => void inflight.delete(key);
  started.then(done, done);
  return started;
}

function remember(key: string, value: PageInspectionResource): void {
  memory.delete(key);
  memory.set(key, { value, at: Date.now() });
  // Maps iterate in insertion order, so the first key is the least recently stored.
  for (const oldest of memory.keys()) {
    if (memory.size <= MAX_ENTRIES) break;
    memory.delete(oldest);
  }
}

/** For tests: forget everything. */
export function resetPageInspections(): void {
  memory.clear();
  loading.clear();
  reading.clear();
}
