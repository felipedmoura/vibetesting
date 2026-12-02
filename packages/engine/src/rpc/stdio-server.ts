import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import {
  ErrorCode,
  JSON_RPC_VERSION,
  MAX_MESSAGE_BYTES,
  RpcErrorNumber,
  type RpcNotification,
  type RpcNotificationPayloads,
} from '@vibetesting/contracts';
import type { Logger } from '../logger.ts';
import type { RpcDispatcher } from './dispatcher.ts';
import type { Notifier } from './notifier.ts';

/**
 * Newline-delimited JSON-RPC over stdio. stdout carries protocol messages
 * only; requests are handled concurrently and answered as they complete.
 */
export class StdioServer implements Notifier {
  private dispatcher: RpcDispatcher | null = null;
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
    while (this.inFlight.size > 0) {
      await Promise.allSettled([...this.inFlight]);
    }
  }

  notify<N extends RpcNotification>(method: N, params: RpcNotificationPayloads[N]): void {
    this.write({ jsonrpc: JSON_RPC_VERSION, method, params });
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
