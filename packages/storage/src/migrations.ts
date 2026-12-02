import type { Database } from './database.ts';

interface Migration {
  version: number;
  name: string;
  sql: string;
}

/**
 * Ordered, append-only schema migrations. Never edit a released migration;
 * add a new one. The applied version is tracked in PRAGMA user_version.
 */
const migrations: readonly Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    sql: `
      CREATE TABLE projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE environments (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        kind TEXT NOT NULL,
        base_url TEXT NOT NULL,
        allowed_domains TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (project_id, name)
      );
      CREATE INDEX environments_project_id ON environments(project_id);

      -- Secret values live in the OS keychain; only their reference is stored.
      CREATE TABLE environment_variables (
        id TEXT PRIMARY KEY,
        environment_id TEXT NOT NULL REFERENCES environments(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        value TEXT,
        is_secret INTEGER NOT NULL CHECK (is_secret IN (0, 1)),
        secret_ref TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (environment_id, name),
        CHECK ((is_secret = 1 AND value IS NULL AND secret_ref IS NOT NULL)
            OR (is_secret = 0 AND value IS NOT NULL AND secret_ref IS NULL))
      );

      CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      -- Append-only audit trail. Values are JSON and never contain secrets.
      CREATE TABLE audit_log (
        id TEXT PRIMARY KEY,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        old_value TEXT,
        new_value TEXT,
        context TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX audit_log_entity ON audit_log(entity_type, entity_id);

      CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log
      BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
    `,
  },
];

export const schemaVersion = migrations.at(-1)?.version ?? 0;

export function runMigrations(database: Database): void {
  const current = database.get<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0;

  for (const migration of migrations) {
    if (migration.version <= current) {
      continue;
    }
    database.transaction(() => {
      database.exec(migration.sql);
      database.exec(`PRAGMA user_version = ${migration.version}`);
    });
  }
}
