import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import {
  ErrorCode,
  JSON_RPC_VERSION,
  MAX_MESSAGE_BYTES,
  RpcErrorNumber,
  type RpcNotification,
  type RpcNotificationPayloads,
  type ShellMethod,
  type ShellParams,
  type ShellResult,
} from '@vibetesting/contracts';
import type { Logger } from '../logger.ts';
import type { RpcDispatcher } from './dispatcher.ts';
import type { Notifier } from './notifier.ts';
import { ShellRequestError, type ShellClient } from './shell-client.ts';

/** The shell answers from the keychain; anything slower than this is treated as lost. */
const SHELL_REQUEST_TIMEOUT_MS = 10_000;

interface PendingShellRequest {
  resolve(result: unknown): void;
  reject(error: Error): void;
  timer: NodeJS.Timeout;
}

/**
 * Newline-delimited JSON-RPC over stdio. stdout carries protocol messages
 * only; requests are handled concurrently and answered as they complete.
 */
export class StdioServer implements Notifier, ShellClient {
  private dispatcher: RpcDispatcher | null = null;
  private readonly shellRequests = new Map<string, PendingShellRequest>();
  private nextShellRequestId = 1;
  private readonly inFlight = new Set<Promise<void>>();

  constructor(
    private readonly input: Readable,
    private readonly output: Writable,
    private readonly logger: Logger,
  ) {}

  /**
   * Starts reading; resolves once the input closed (the shell went away) and
   * every request already received has been answered.
   */
  async listen(dispatcher: RpcDispatcher): Promise<void> {
    this.dispatcher = dispatcher;
    const lines = createInterface({ input: this.input, crlfDelay: Infinity });
    lines.on('line', (line) => {
      const handling = this.handleLine(line);
      this.inFlight.add(handling);
      void handling.finally(() => this.inFlight.delete(handling));
    });
    await new Promise((resolve) => lines.once('close', resolve));
    this.failShellRequests('The desktop shell closed the connection');
    while (this.inFlight.size > 0) {
      await Promise.allSettled([...this.inFlight]);
    }
  }

  notify<N extends RpcNotification>(method: N, params: RpcNotificationPayloads[N]): void {
    this.write({ jsonrpc: JSON_RPC_VERSION, method, params });
  }

  /** Asks the desktop shell to do something only it can (e.g. read a keychain secret). */
  request<M extends ShellMethod>(method: M, params: ShellParams<M>): Promise<ShellResult<M>> {
    const id = `engine-${this.nextShellRequestId++}`;
    return new Promise<ShellResult<M>>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.shellRequests.delete(id);
        reject(new ShellRequestError(`Shell did not answer ${method}`));
      }, SHELL_REQUEST_TIMEOUT_MS);
      this.shellRequests.set(id, { resolve: resolve as (result: unknown) => void, reject, timer });
      this.write({ jsonrpc: JSON_RPC_VERSION, id, method, params });
    });
  }

  /** True (and handled) when the message answers a request the engine sent to the shell. */
  private settleShellResponse(message: unknown): boolean {
    if (typeof message !== 'object' || message === null) return false;
    const { id, method, result, error } = message as Record<string, unknown>;
    if (typeof id !== 'string' || method !== undefined) return false;
    const pending = this.shellRequests.get(id);
    if (!pending) return true;
    this.shellRequests.delete(id);
    clearTimeout(pending.timer);
    if (error !== undefined) {
      pending.reject(new ShellRequestError('The shell rejected the request'));
    } else {
      pending.resolve(result);
    }
    return true;
  }

  private failShellRequests(reason: string): void {
    for (const [id, pending] of this.shellRequests) {
      clearTimeout(pending.timer);
      pending.reject(new ShellRequestError(reason));
      this.shellRequests.delete(id);
    }
  }

  private async handleLine(line: string): Promise<void> {
    if (line.trim() === '' || !this.dispatcher) return;
    if (Buffer.byteLength(line) > MAX_MESSAGE_BYTES) {
      this.writeParseError('Message too large');
      return;
    }
    let message: unknown;
    try {
      message = JSON.parse(line);
    } catch {
      this.writeParseError('Malformed JSON');
      return;
    }
    if (this.settleShellResponse(message)) return;
    this.write(await this.dispatcher.dispatch(message));
  }

  private writeParseError(message: string): void {
    this.logger.warn('Rejected protocol message', { reason: message });
    this.write({
      jsonrpc: JSON_RPC_VERSION,
      id: null,
      error: { code: RpcErrorNumber.ParseError, message, data: { key: ErrorCode.InvalidRequest } },
    });
  }

  private write(message: object): void {
    this.output.write(`${JSON.stringify(message)}\n`);
  }
}
