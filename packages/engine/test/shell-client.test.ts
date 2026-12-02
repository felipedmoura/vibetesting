import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShellMethod } from '@vibetesting/contracts';
import { createLogger } from '../src/logger.ts';
import { ShellRequestError } from '../src/rpc/shell-client.ts';
import { StdioServer } from '../src/rpc/stdio-server.ts';
import { createTestEngine, type TestEngine } from './helpers.ts';

const ref = 'vt-secret-0b6f1a52-3c2d-4e8f-9a1b-2c3d4e5f6a7b';

/** Drives the real stdio server with in-memory streams, like the desktop shell would. */
describe('engine requests to the shell', () => {
  let test: TestEngine;
  let input: PassThrough;
  let output: PassThrough;
  let server: StdioServer;
  let listening: Promise<void>;
  let written: Record<string, unknown>[];

  beforeEach(() => {
    test = createTestEngine();
    input = new PassThrough();
    output = new PassThrough();
    written = [];
    output.on('data', (chunk: Buffer) => {
      for (const line of chunk.toString().split('\n').filter(Boolean)) {
        written.push(JSON.parse(line) as Record<string, unknown>);
      }
    });
    server = new StdioServer(
      input,
      output,
      createLogger(() => undefined),
    );
    listening = server.listen(test.engine.dispatcher);
  });

  afterEach(async () => {
    vi.useRealTimers();
    input.end();
    await listening;
    await test.close();
  });

  const reply = (message: object) => input.write(`${JSON.stringify(message)}\n`);

  it('sends a request with a string id and resolves with the shell result', async () => {
    const pending = server.request(ShellMethod.SecretsGet, { refs: [ref] });
    await vi.waitFor(() => expect(written).toHaveLength(1));

    expect(written[0]).toMatchObject({
      jsonrpc: '2.0',
      method: 'secrets.get',
      params: { refs: [ref] },
    });
    const id = written[0]!.id;
    expect(id).toMatch(/^engine-\d+$/);

    reply({ jsonrpc: '2.0', id, result: { values: { [ref]: 'hunter2' } } });
    await expect(pending).resolves.toEqual({ values: { [ref]: 'hunter2' } });
  });

  it('rejects when the shell answers with an error, without leaking its message', async () => {
    const pending = server.request(ShellMethod.SecretsGet, { refs: [ref] });
    await vi.waitFor(() => expect(written).toHaveLength(1));
    reply({ jsonrpc: '2.0', id: written[0]!.id, error: { code: -32000, message: 'boom' } });
    await expect(pending).rejects.toBeInstanceOf(ShellRequestError);
  });

  it('keeps concurrent requests apart by id', async () => {
    const first = server.request(ShellMethod.SecretsGet, { refs: [ref] });
    const second = server.request(ShellMethod.SecretsGet, { refs: [ref] });
    await vi.waitFor(() => expect(written).toHaveLength(2));

    reply({ jsonrpc: '2.0', id: written[1]!.id, result: { values: { [ref]: 'second' } } });
    reply({ jsonrpc: '2.0', id: written[0]!.id, result: { values: { [ref]: 'first' } } });
    await expect(first).resolves.toEqual({ values: { [ref]: 'first' } });
    await expect(second).resolves.toEqual({ values: { [ref]: 'second' } });
  });

  it('does not mistake shell responses for engine requests, and still serves them', async () => {
    reply({ jsonrpc: '2.0', id: 'engine-999', result: {} });
    reply({ jsonrpc: '2.0', id: 7, method: 'system.ping', params: {} });
    await vi.waitFor(() => expect(written.some(({ id }) => id === 7)).toBe(true));
    expect(written.find(({ id }) => id === 7)).toHaveProperty('result');
  });

  it('gives up when the shell never answers', async () => {
    vi.useFakeTimers();
    const pending = server.request(ShellMethod.SecretsGet, { refs: [ref] });
    const assertion = expect(pending).rejects.toBeInstanceOf(ShellRequestError);
    await vi.advanceTimersByTimeAsync(11_000);
    await assertion;
  });

  it('fails pending requests when the shell goes away', async () => {
    const pending = server.request(ShellMethod.SecretsGet, { refs: [ref] });
    const assertion = expect(pending).rejects.toBeInstanceOf(ShellRequestError);
    input.end();
    await assertion;
  });
});

describe('logger secret scrubbing', () => {
  it('removes tracked secrets from any line, including JSON-escaped forms, until released', () => {
    const lines: string[] = [];
    const logger = createLogger((line) => lines.push(line));
    const release = logger.trackSecret('v4l"u\\e-zq');

    logger.warn('typing v4l"u\\e-zq into the field', { note: 'again v4l"u\\e-zq' });
    expect(lines[0]).not.toContain('zq');
    expect(lines[0]).toContain('[REDACTED]');

    release();
    logger.warn('typing v4l"u\\e-zq');
    expect(lines[1]).toContain('zq');
  });

  it('ignores an empty secret instead of redacting everything', () => {
    const lines: string[] = [];
    const logger = createLogger((line) => lines.push(line));
    logger.trackSecret('');
    logger.info('hello');
    expect(lines[0]).toContain('hello');
  });
});
