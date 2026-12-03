import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { AiErrorKey, ProviderKind, createProvider, type ModelProvider } from '../src/index.ts';

interface Seen {
  url: string;
  headers: IncomingMessage['headers'];
  body: Record<string, unknown>;
}

let server: Server | undefined;

/** Starts a local server answering every request with `status` and `payload`. */
async function serve(status: number, payload: unknown): Promise<{ url: string; seen: Seen[] }> {
  const seen: Seen[] = [];
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      seen.push({
        url: req.url ?? '',
        headers: req.headers,
        body: JSON.parse(Buffer.concat(chunks).toString() || '{}') as Record<string, unknown>,
      });
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(typeof payload === 'string' ? payload : JSON.stringify(payload));
    });
  });
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen };
}

afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
});

const request = {
  system: 'sys',
  messages: [{ role: 'user' as const, content: 'hi' }],
  maxOutputTokens: 100,
};

const replies: Record<ProviderKind, unknown> = {
  anthropic: {
    content: [{ type: 'text', text: 'hello' }],
    usage: { input_tokens: 7, output_tokens: 3 },
  },
  'openai-compatible': {
    choices: [{ message: { content: 'hello' } }],
    usage: { prompt_tokens: 7, completion_tokens: 3 },
  },
  ollama: { message: { content: 'hello' }, prompt_eval_count: 7, eval_count: 3 },
};

const paths: Record<ProviderKind, string> = {
  anthropic: '/v1/messages',
  'openai-compatible': '/chat/completions',
  ollama: '/api/chat',
};

const build = (kind: ProviderKind, baseUrl: string, apiKey?: string): ModelProvider =>
  createProvider(kind, { model: 'm', baseUrl, ...(apiKey ? { apiKey } : {}) });

describe.each(Object.values(ProviderKind))('%s adapter', (kind) => {
  it('sends the request and reads text and usage', async () => {
    const { url, seen } = await serve(200, replies[kind]);
    const reply = await build(kind, url, 'secret-key').complete(request);
    expect(reply).toEqual({ text: 'hello', usage: { inputTokens: 7, outputTokens: 3 } });
    expect(seen[0]?.url).toBe(paths[kind]);
    expect(seen[0]?.body['model']).toBe('m');
    expect(JSON.stringify(seen[0]?.body)).toContain('sys');
  });

  it.each([
    [401, AiErrorKey.Unauthorized],
    [403, AiErrorKey.Unauthorized],
    [429, AiErrorKey.RateLimited],
    [503, AiErrorKey.Unreachable],
    [400, AiErrorKey.BadReply],
  ])('maps HTTP %i to %s without exposing the vendor message', async (status, key) => {
    const { url } = await serve(status, { error: { message: 'echoed prompt text' } });
    await expect(build(kind, url).complete(request)).rejects.toMatchObject({
      key,
      message: key,
    });
  });

  it('rejects malformed and empty bodies', async () => {
    const { url } = await serve(200, '<html>');
    await expect(build(kind, url).complete(request)).rejects.toMatchObject({
      key: AiErrorKey.BadReply,
    });
    await server?.close();
    const empty = await serve(200, {});
    await expect(build(kind, empty.url).complete(request)).rejects.toMatchObject({
      key: AiErrorKey.BadReply,
    });
  });

  it('reports an unreachable server and honours cancellation', async () => {
    await expect(build(kind, 'http://127.0.0.1:1').complete(request)).rejects.toMatchObject({
      key: AiErrorKey.Unreachable,
    });
    const controller = new AbortController();
    controller.abort();
    await expect(
      build(kind, 'http://127.0.0.1:1').complete({ ...request, signal: controller.signal }),
    ).rejects.toMatchObject({ key: AiErrorKey.Cancelled });
  });
});

describe('credentials', () => {
  it('sends the Anthropic key as x-api-key and the OpenAI key as a bearer token', async () => {
    const a = await serve(200, replies.anthropic);
    await build(ProviderKind.Anthropic, a.url, 'k1').complete(request);
    expect(a.seen[0]?.headers['x-api-key']).toBe('k1');
    expect(a.seen[0]?.headers['anthropic-version']).toBeDefined();
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    const o = await serve(200, replies['openai-compatible']);
    await build(ProviderKind.OpenAiCompatible, o.url, 'k2').complete(request);
    expect(o.seen[0]?.headers['authorization']).toBe('Bearer k2');
  });

  it('times out slow servers as unreachable', async () => {
    server = createServer(() => undefined);
    await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const provider = createProvider(ProviderKind.Ollama, {
      model: 'm',
      baseUrl: url,
      timeoutMs: 100,
    });
    await expect(provider.complete(request)).rejects.toMatchObject({ key: AiErrorKey.Unreachable });
    server.closeAllConnections();
  });
});
