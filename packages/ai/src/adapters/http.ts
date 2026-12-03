import { AiError, AiErrorKey } from '../provider.ts';

export const REQUEST_TIMEOUT_MS = 60_000;

export interface AdapterConfig {
  model: string;
  baseUrl: string;
  /** Not needed by local providers. */
  apiKey?: string;
  timeoutMs?: number;
  /** Replaceable for tests. */
  fetch?: typeof fetch;
}

/**
 * POSTs JSON and returns the parsed body. Failures become {@link AiError} keys only: the vendor's
 * own message is dropped because it can echo parts of the prompt.
 */
export async function postJson(
  config: AdapterConfig,
  path: string,
  headers: Record<string, string>,
  body: unknown,
  signal: AbortSignal | undefined,
): Promise<unknown> {
  const timeout = AbortSignal.timeout(config.timeoutMs ?? REQUEST_TIMEOUT_MS);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let response: Response;
  try {
    response = await (config.fetch ?? fetch)(joinUrl(config.baseUrl, path), {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: combined,
    });
  } catch {
    throw new AiError(signal?.aborted ? AiErrorKey.Cancelled : AiErrorKey.Unreachable);
  }
  if (response.status === 401 || response.status === 403) {
    throw new AiError(AiErrorKey.Unauthorized);
  }
  if (response.status === 429) throw new AiError(AiErrorKey.RateLimited);
  if (response.status >= 500) throw new AiError(AiErrorKey.Unreachable);
  if (!response.ok) throw new AiError(AiErrorKey.BadReply);
  try {
    return await response.json();
  } catch {
    throw new AiError(AiErrorKey.BadReply);
  }
}

function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, '')}${path}`;
}

/** Reads `value` as an object, or fails as a bad reply. */
export function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null) throw new AiError(AiErrorKey.BadReply);
  return value as Record<string, unknown>;
}

export function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}
