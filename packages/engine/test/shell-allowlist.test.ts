import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MAX_MESSAGE_BYTES,
  MAX_SECRET_REFS_PER_REQUEST,
  rpcMethods,
  shellMethods,
} from '@vibetesting/contracts';

const allowlistSource = readFileSync(
  join(import.meta.dirname, '../../../apps/desktop/src-tauri/src/allowlist.rs'),
  'utf8',
);

/** The Rust shell relays only methods it lists; both sides must agree. */
describe('desktop shell allowlist', () => {
  it('mirrors every RpcMethod exactly', () => {
    const block = /ALLOWED_METHODS: &\[&str\] = &\[([\s\S]*?)\];/.exec(allowlistSource)?.[1] ?? '';
    const rustMethods = [...block.matchAll(/"([^"]+)"/g)].map((match) => match[1]);

    expect([...rustMethods].sort()).toEqual([...rpcMethods].sort());
  });

  it('uses the same message size limit', () => {
    expect(allowlistSource).toContain(
      `MAX_MESSAGE_BYTES: usize = ${MAX_MESSAGE_BYTES / 1024} * 1024`,
    );
  });

  it('accepts exactly the shell methods the engine may call', () => {
    const block = /SHELL_METHODS: &\[&str\] = &\[([\s\S]*?)\];/.exec(allowlistSource)?.[1] ?? '';
    const rustMethods = [...block.matchAll(/"([^"]+)"/g)].map((match) => match[1]);

    expect([...rustMethods].sort()).toEqual([...shellMethods].sort());
  });

  it('uses the same secret reference limit', () => {
    expect(allowlistSource).toContain(
      `MAX_SECRET_REFS_PER_REQUEST: usize = ${MAX_SECRET_REFS_PER_REQUEST}`,
    );
  });
});
