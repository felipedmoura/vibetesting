import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ErrorCode, RpcErrorNumber, RpcMethod } from '@vibetesting/contracts';
import { schemaVersion } from '@vibetesting/storage';
import { createTestEngine, errorOf, resultOf, type TestEngine } from './helpers.ts';

describe('RPC dispatcher', () => {
  let test: TestEngine;

  beforeEach(() => {
    test = createTestEngine();
  });

  afterEach(() => test.close());

  it('answers ping with versions', async () => {
    const result = resultOf<{ schemaVersion: number }>(await test.call(RpcMethod.SystemPing));
    expect(result.schemaVersion).toBe(schemaVersion);
  });

  it('rejects malformed envelopes', async () => {
    const response = await test.engine.dispatcher.dispatch({ id: 1, method: 'system.ping' });
    expect(errorOf(response)).toMatchObject({
      code: RpcErrorNumber.InvalidRequest,
      data: { key: ErrorCode.InvalidRequest },
    });
  });

  it('rejects unknown methods', async () => {
    const response = await test.engine.dispatcher.dispatch({
      jsonrpc: '2.0',
      id: 7,
      method: 'fs.readFile',
    });
    expect(response.id).toBe(7);
    expect(errorOf(response).data.key).toBe(ErrorCode.UnknownMethod);
  });

  it('returns translatable validation issues', async () => {
    const response = await test.call(RpcMethod.ProjectsCreate, { name: '   ' });
    expect(errorOf(response)).toMatchObject({
      code: RpcErrorNumber.InvalidParams,
      data: { key: ErrorCode.Validation, issues: [{ path: 'name', key: 'validation.required' }] },
    });
  });

  it('maps domain errors and hides internal details', async () => {
    const response = await test.call(RpcMethod.ProjectsGet, {
      id: '00000000-0000-4000-8000-000000000000',
    });
    expect(errorOf(response)).toMatchObject({
      code: RpcErrorNumber.Domain,
      data: { key: ErrorCode.ProjectNotFound },
    });
  });
});
