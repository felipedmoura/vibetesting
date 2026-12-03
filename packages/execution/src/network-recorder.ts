import type { BrowserContext, Request } from 'playwright-core';

/** Most requests kept per run; the first ones are kept and later ones counted as dropped. */
export const MAX_RECORDED_REQUESTS = 500;
const MAX_URL_LENGTH = 300;
/** Query parameters whose values are replaced: they commonly carry credentials. */
const SENSITIVE_PARAMETER = /token|key|secret|pass|auth|session|sig|credential|code/i;

export interface RecordedRequest {
  method: string;
  /** Address without fragment; values of sensitive query parameters are hidden. */
  url: string;
  resourceType: string;
  /** Null when no response arrived (the request failed or is still pending). */
  status: number | null;
  /** The request errored or answered with status 400 or above. */
  failed: boolean;
  durationMs: number | null;
}

/** Hides credentials in a URL and keeps it short enough to store. */
export function redactUrl(url: string): string {
  try {
    const address = new URL(url);
    address.hash = '';
    for (const name of [...address.searchParams.keys()]) {
      if (SENSITIVE_PARAMETER.test(name)) address.searchParams.set(name, '***');
    }
    address.username = '';
    address.password = '';
    const text = address.toString();
    return text.length > MAX_URL_LENGTH ? `${text.slice(0, MAX_URL_LENGTH)}...` : text;
  } catch {
    return url.slice(0, MAX_URL_LENGTH);
  }
}

interface Pending {
  entry: RecordedRequest;
  startedAt: number;
}

/**
 * Records the requests a browser context makes: method, address, type, status and timing.
 * Bodies and headers are never read, so nothing a page sends or receives is kept.
 */
export class NetworkRecorder {
  private readonly requests: RecordedRequest[] = [];
  private readonly pending = new Map<Request, Pending>();
  private dropped = 0;

  private readonly onRequest = (request: Request) => {
    const entry: RecordedRequest = {
      method: request.method(),
      url: redactUrl(request.url()),
      resourceType: request.resourceType(),
      status: null,
      failed: false,
      durationMs: null,
    };
    if (this.requests.length >= MAX_RECORDED_REQUESTS) {
      this.dropped += 1;
      return;
    }
    this.requests.push(entry);
    this.pending.set(request, { entry, startedAt: Date.now() });
  };

  private readonly onResponse = (response: { request(): Request; status(): number }) => {
    const item = this.pending.get(response.request());
    if (!item) return;
    item.entry.status = response.status();
    item.entry.failed = response.status() >= 400;
  };

  private readonly onFinished = (request: Request) => {
    const item = this.pending.get(request);
    if (!item) return;
    item.entry.durationMs = Date.now() - item.startedAt;
    this.pending.delete(request);
  };

  private readonly onFailed = (request: Request) => {
    const item = this.pending.get(request);
    if (!item) return;
    // A navigation that replaces a request aborts it: that is not a failure of the page.
    const aborted = request.failure()?.errorText.includes('ERR_ABORTED') ?? false;
    item.entry.failed = !aborted;
    item.entry.durationMs = Date.now() - item.startedAt;
    this.pending.delete(request);
  };

  constructor(private readonly context: BrowserContext) {
    context.on('request', this.onRequest);
    context.on('response', this.onResponse);
    context.on('requestfinished', this.onFinished);
    context.on('requestfailed', this.onFailed);
  }

  entries(): readonly RecordedRequest[] {
    return this.requests;
  }

  /** Requests that were not recorded because the limit was reached. */
  get droppedCount(): number {
    return this.dropped;
  }

  /** Requests that failed, optionally only those whose address contains `urlContains`. */
  failures(urlContains?: string): RecordedRequest[] {
    return this.requests.filter(
      (entry) => entry.failed && (urlContains === undefined || entry.url.includes(urlContains)),
    );
  }

  dispose(): void {
    this.context.off('request', this.onRequest);
    this.context.off('response', this.onResponse);
    this.context.off('requestfinished', this.onFinished);
    this.context.off('requestfailed', this.onFailed);
  }
}
