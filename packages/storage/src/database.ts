import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite';
import { runMigrations } from './migrations.ts';

export type SqlParameters = Record<string, SQLInputValue>;
export type SqlRow = Record<string, unknown>;

/**
 * Thin wrapper over node:sqlite (synchronous, built into Node, no native
 * addon to package). Adds cached statements and nestable transactions.
 */
export class Database {
  private readonly statements = new Map<string, StatementSync>();
  private transactionDepth = 0;

  private constructor(private readonly connection: DatabaseSync) {}

  /** Opens (or creates) the database and applies pending migrations. */
  static open(path: string): Database {
    const connection = new DatabaseSync(path);
    connection.exec('PRAGMA foreign_keys = ON');
    if (path !== ':memory:') {
      connection.exec('PRAGMA journal_mode = WAL');
    }
    const database = new Database(connection);
    runMigrations(database);
    return database;
  }

  run(sql: string, parameters: SqlParameters = {}): number {
    return Number(this.statement(sql).run(parameters).changes);
  }

  get<T extends SqlRow>(sql: string, parameters: SqlParameters = {}): T | undefined {
    return this.statement(sql).get(parameters) as T | undefined;
  }

  all<T extends SqlRow>(sql: string, parameters: SqlParameters = {}): T[] {
    return this.statement(sql).all(parameters) as T[];
  }

  exec(sql: string): void {
    this.connection.exec(sql);
  }

  /**
   * Runs `work` atomically. Nested calls use savepoints, so a service can
   * call another service's transactional method safely.
   */
  transaction<T>(work: () => T): T {
    const savepoint = `sp_${this.transactionDepth}`;
    this.connection.exec(this.transactionDepth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${savepoint}`);
    this.transactionDepth += 1;
    try {
      const result = work();
      this.transactionDepth -= 1;
      this.connection.exec(this.transactionDepth === 0 ? 'COMMIT' : `RELEASE ${savepoint}`);
      return result;
    } catch (error) {
      this.transactionDepth -= 1;
      this.connection.exec(
        this.transactionDepth === 0
          ? 'ROLLBACK'
          : `ROLLBACK TO ${savepoint}; RELEASE ${savepoint}`,
      );
      throw error;
    }
  }

  close(): void {
    this.statements.clear();
    this.connection.close();
  }

  private statement(sql: string): StatementSync {
    let statement = this.statements.get(sql);
    if (!statement) {
      statement = this.connection.prepare(sql);
      this.statements.set(sql, statement);
    }
    return statement;
  }
}
