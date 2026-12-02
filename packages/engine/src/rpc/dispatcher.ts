import {
  ErrorCode,
  JSON_RPC_VERSION,
  RpcErrorNumber,
  ValidationKey,
  isRpcMethod,
  rpcParamSchemas,
  type RpcErrorObject,
  type RpcFailureMessage,
  type RpcMethod,
  type RpcResponseMessage,
  type ValidationIssue,
} from '@vibetesting/contracts';
import type { z } from 'zod';
import { EngineError } from '../errors.ts';
import type { Logger } from '../logger.ts';
import type { Handler, HandlerMap } from './handler.ts';

function toValidationIssues(error: z.ZodError): ValidationIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.join('.'),
    key: issue.message.startsWith('validation.') ? issue.message : ValidationKey.Invalid,
  }));
}

function failure(id: number | null, error: RpcErrorObject): RpcFailureMessage {
  return { jsonrpc: JSON_RPC_VERSION, id, error };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Validates a decoded request, runs its handler and builds the response. */
export class RpcDispatcher {
  constructor(
    private readonly handlers: HandlerMap,
    private readonly logger: Logger,
  ) {}

  async dispatch(message: unknown): Promise<RpcResponseMessage> {
    if (
      !isRecord(message) ||
      message.jsonrpc !== JSON_RPC_VERSION ||
      !Number.isSafeInteger(message.id) ||
      typeof message.method !== 'string'
    ) {
      const id =
        isRecord(message) && Number.isSafeInteger(message.id) ? (message.id as number) : null;
      return failure(id, {
        code: RpcErrorNumber.InvalidRequest,
        message: 'Invalid JSON-RPC request',
        data: { key: ErrorCode.InvalidRequest },
      });
    }

    const id = message.id as number;
    const method = message.method;
    if (!isRpcMethod(method)) {
      return failure(id, {
        code: RpcErrorNumber.MethodNotFound,
        message: `Unknown method ${method}`,
        data: { key: ErrorCode.UnknownMethod },
      });
    }

    try {
      const parsed = rpcParamSchemas[method].safeParse(message.params ?? {});
      if (!parsed.success) {
        throw EngineError.validation(toValidationIssues(parsed.error));
      }
      const handler = this.handlers[method] as Handler<RpcMethod>;
      const outcome = await handler(parsed.data as never);
      return {
        jsonrpc: JSON_RPC_VERSION,
        id,
        result: outcome.result,
        ...(outcome.releasedSecretRefs?.length
          ? { releasedSecretRefs: outcome.releasedSecretRefs }
          : {}),
      };
    } catch (error) {
      return failure(id, this.toErrorObject(method, error));
    }
  }

  private toErrorObject(method: RpcMethod, error: unknown): RpcErrorObject {
    if (error instanceof EngineError) {
      return {
        code: error.rpcNumber,
        message: error.message,
        data: { key: error.code, ...(error.issues ? { issues: error.issues } : {}) },
      };
    }
    // Unexpected failure: log details locally, return nothing internal.
    this.logger.error('Unhandled error in handler', { method, error });
    return {
      code: RpcErrorNumber.Internal,
      message: 'Internal error',
      data: { key: ErrorCode.Internal },
    };
  }
}
