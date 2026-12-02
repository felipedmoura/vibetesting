import { ErrorCode, RpcErrorNumber, type ValidationIssue } from '@vibetesting/contracts';

/**
 * Expected, user-facing failure. `code` doubles as the translation key the UI
 * shows; `message` is technical English for logs.
 */
export class EngineError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly rpcNumber: number = RpcErrorNumber.Domain,
    readonly issues?: ValidationIssue[],
  ) {
    super(message);
    this.name = 'EngineError';
  }

  static notFound(code: ErrorCode, entity: string, id: string): EngineError {
    return new EngineError(code, `${entity} ${id} not found`);
  }

  static validation(issues: ValidationIssue[]): EngineError {
    return new EngineError(
      ErrorCode.Validation,
      'Invalid params',
      RpcErrorNumber.InvalidParams,
      issues,
    );
  }
}
