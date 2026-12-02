import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Locale, LogAction, RpcMethod, type SettingsResource } from '@vibetesting/contracts';
import { redact } from '../src/logger.ts';
import { createTestEngine, resultOf, type TestEngine } from './helpers.ts';

describe('settings', () => {
  let test: TestEngine;

  beforeEach(() => {
    test = createTestEngine();
  });

  afterEach(() => test.close());

  it('defaults to English and persists the chosen locale', async () => {
    expect(resultOf<SettingsResource>(await test.call(RpcMethod.SettingsGet))).toEqual({
      locale: Locale.English,
    });

    await test.call(RpcMethod.SettingsUpdate, { locale: Locale.Portuguese });

    expect(resultOf<SettingsResource>(await test.call(RpcMethod.SettingsGet)).locale).toBe('pt');
    expect(test.audit.listByEntity('settings', 'locale')[0]).toMatchObject({
      action: LogAction.SettingsLocaleUpdated,
      oldValue: 'en',
      newValue: 'pt',
    });
  });
});

describe('redact', () => {
  it('masks sensitive keys at any depth', () => {
    expect(
      redact({
        url: 'https://x',
        headers: { Authorization: 'Bearer abc', cookie: 'a=b' },
        password: 'p',
      }),
    ).toEqual({
      url: 'https://x',
      headers: { Authorization: '[REDACTED]', cookie: '[REDACTED]' },
      password: '[REDACTED]',
    });
  });
});
