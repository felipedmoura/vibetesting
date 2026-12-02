import { describe, expect, it } from 'vitest';
import { ErrorCode, RpcMethod } from '@vibetesting/contracts';
import {
  EngineRequestError,
  engineRequest,
  isDesktopRuntime,
  toEngineRequestError,
} from '../src/lib/engine-client.ts';

describe('engine client', () => {
  it('maps a shell/engine error object to a translatable error', () => {
    const error = toEngineRequestError({
      code: -32602,
      message: 'Invalid params',
      data: { key: ErrorCode.Validation, issues: [{ path: 'name', key: 'validation.required' }] },
    });

    expect(error).toBeInstanceOf(EngineRequestError);
    expect(error.key).toBe(ErrorCode.Validation);
    expect(error.issueFor('name')).toBe('validation.required');
    expect(error.issueFor('description')).toBeUndefined();
  });

  it('treats unknown failures as internal errors', () => {
    expect(toEngineRequestError(new Error('boom')).key).toBe(ErrorCode.Internal);
  });

  it('refuses to call the engine outside the desktop runtime', async () => {
    expect(isDesktopRuntime()).toBe(false);
    await expect(engineRequest(RpcMethod.ProjectsList)).rejects.toMatchObject({
      key: ErrorCode.EngineUnavailable,
    });
  });
});
