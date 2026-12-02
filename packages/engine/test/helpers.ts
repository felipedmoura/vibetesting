import { homedir } from 'node:os';
import { join } from 'node:path';
import type {
  RpcMethod,
  RpcNotification,
  RpcParams,
  RpcResponseMessage,
} from '@vibetesting/contracts';
import { AuditLogRepository, Database } from '@vibetesting/storage';
import { createEngine, type Engine } from '../src/engine.ts';
import { createLogger } from '../src/logger.ts';

export interface RecordedNotification {
  method: RpcNotification;
  params: unknown;
}

export interface TestEngine {
  engine: Engine;
  database: Database;
  audit: AuditLogRepository;
  notifications: RecordedNotification[];
  logs: string[];
  call<M extends RpcMethod>(method: M, params?: RpcParams<M>): Promise<RpcResponseMessage>;
  close(): Promise<void>;
}

/** Browsers used by tests; override with VIBETESTING_TEST_BROWSERS_PATH. */
export const testBrowsersPath =
  process.env.VIBETESTING_TEST_BROWSERS_PATH ?? join(homedir(), '.cache', 'ms-playwright');

let nextId = 1;

export function createTestEngine(): TestEngine {
  const database = Database.open(':memory:');
  const notifications: RecordedNotification[] = [];
  const logs: string[] = [];
  const engine = createEngine({
    database,
    notifier: { notify: (method, params) => notifications.push({ method, params }) },
    logger: createLogger((line) => logs.push(line)),
    browser: { browsersPath: testBrowsersPath, headless: true },
  });

  return {
    engine,
    database,
    audit: new AuditLogRepository(database),
    notifications,
    logs,
    call: (method, params) =>
      engine.dispatcher.dispatch({ jsonrpc: '2.0', id: nextId++, method, params: params ?? {} }),
    close: async () => {
      await engine.shutdown();
      database.close();
    },
  };
}

export function resultOf<T>(response: RpcResponseMessage): T {
  if ('error' in response) {
    throw new Error(`Unexpected error response: ${JSON.stringify(response.error)}`);
  }
  return response.result as T;
}

export function errorOf(response: RpcResponseMessage) {
  if (!('error' in response)) {
    throw new Error(`Expected an error, got ${JSON.stringify(response.result)}`);
  }
  return response.error;
}
