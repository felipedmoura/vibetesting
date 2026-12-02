import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import {
  ErrorCode,
  type RpcErrorObject,
  type RpcMethod,
  type RpcNotification,
  type RpcNotificationPayloads,
  type RpcParams,
  type RpcResult,
  type ValidationIssue,
} from '@vibetesting/contracts';

/** Event names emitted by the Rust shell (src-tauri/src/engine.rs). */
const NOTIFICATION_EVENT = 'engine://notification';
const STATUS_EVENT = 'engine://status';

/** A failed engine call. `key` is a translation key; `issues` carry field errors. */
export class EngineRequestError extends Error {
  constructor(
    readonly key: string,
    message: string,
    readonly issues: ValidationIssue[] = [],
  ) {
    super(message);
    this.name = 'EngineRequestError';
  }

  /** Translation key of the first issue on `path`, if any. */
  issueFor(path: string): string | undefined {
    return this.issues.find((issue) => issue.path === path)?.key;
  }
}

function isRpcErrorObject(value: unknown): value is RpcErrorObject {
  return (
    typeof value === 'object' &&
    value !== null &&
    'data' in value &&
    typeof (value as RpcErrorObject).data?.key === 'string'
  );
}

export function toEngineRequestError(error: unknown): EngineRequestError {
  if (error instanceof EngineRequestError) return error;
  if (isRpcErrorObject(error)) {
    return new EngineRequestError(error.data.key, error.message, error.data.issues ?? []);
  }
  return new EngineRequestError(ErrorCode.Internal, String(error));
}

/** True inside the Tauri webview; false in a plain browser (no engine there). */
export function isDesktopRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** Calls an engine method through the shell's allowlisted relay. */
export async function engineRequest<M extends RpcMethod>(
  method: M,
  ...params: RpcParams<M> extends Record<string, never> ? [] : [RpcParams<M>]
): Promise<RpcResult<M>> {
  if (!isDesktopRuntime()) {
    throw new EngineRequestError(ErrorCode.EngineUnavailable, 'Desktop runtime not available');
  }
  try {
    return await invoke<RpcResult<M>>('engine_request', { method, params: params[0] ?? {} });
  } catch (error) {
    throw toEngineRequestError(error);
  }
}

interface NotificationMessage {
  method: RpcNotification;
  params: unknown;
}

export async function onEngineNotification<N extends RpcNotification>(
  method: N,
  handler: (params: RpcNotificationPayloads[N]) => void,
): Promise<UnlistenFn> {
  if (!isDesktopRuntime()) return () => undefined;
  return listen<NotificationMessage>(NOTIFICATION_EVENT, ({ payload }) => {
    if (payload.method === method) handler(payload.params as RpcNotificationPayloads[N]);
  });
}

export async function getEngineRunning(): Promise<boolean> {
  if (!isDesktopRuntime()) return false;
  return (await invoke<{ running: boolean }>('engine_status')).running;
}

export async function onEngineStatus(handler: (running: boolean) => void): Promise<UnlistenFn> {
  if (!isDesktopRuntime()) return () => undefined;
  return listen<{ running: boolean }>(STATUS_EVENT, ({ payload }) => handler(payload.running));
}
