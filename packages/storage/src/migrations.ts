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
  {
    version: 2,
    name: 'workflows',
    sql: `
      -- A workflow belongs to one environment; deleting the environment or project removes it.
      CREATE TABLE workflows (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        environment_id TEXT NOT NULL REFERENCES environments(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (project_id, name)
      );
      CREATE INDEX workflows_project_id ON workflows(project_id);
      CREATE INDEX workflows_environment_id ON workflows(environment_id);

      -- Every save appends an immutable version; dsl_json is validated by the engine.
      CREATE TABLE workflow_versions (
        id TEXT PRIMARY KEY,
        workflow_id TEXT NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
        version INTEGER NOT NULL CHECK (version >= 1),
        dsl_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (workflow_id, version)
      );

      CREATE TRIGGER workflow_versions_no_update BEFORE UPDATE ON workflow_versions
      BEGIN SELECT RAISE(ABORT, 'workflow_versions is append-only'); END;

      CREATE TABLE workflow_runs (
        id TEXT PRIMARY KEY,
        workflow_id TEXT NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
        version INTEGER NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('running', 'passed', 'failed', 'cancelled')),
        started_at TEXT NOT NULL,
        finished_at TEXT
      );
      CREATE INDEX workflow_runs_workflow_id ON workflow_runs(workflow_id, started_at);

      -- screenshot_path is relative to the app data directory.
      CREATE TABLE workflow_run_steps (
        run_id TEXT NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
        step_id TEXT NOT NULL,
        position INTEGER NOT NULL CHECK (position >= 0),
        status TEXT NOT NULL CHECK (status IN ('passed', 'failed', 'skipped')),
        error_key TEXT,
        screenshot_path TEXT,
        PRIMARY KEY (run_id, step_id)
      );
    `,
  },
  {
    version: 3,
    name: 'run_step_fallback_flag',
    sql: `
      -- 1 when the preferred locator failed and a fallback matched: the workflow needs a refresh.
      ALTER TABLE workflow_run_steps ADD COLUMN used_fallback INTEGER NOT NULL DEFAULT 0
        CHECK (used_fallback IN (0, 1));
    `,
  },
  {
    version: 4,
    name: 'environment_navigation_restriction',
    sql: `
      -- 1 = browser sessions may only open the base host and the allowed domains.
      ALTER TABLE environments ADD COLUMN restrict_navigation INTEGER NOT NULL DEFAULT 1
        CHECK (restrict_navigation IN (0, 1));
    `,
  },
  {
    version: 5,
    name: 'page_snapshots',
    sql: `
      -- The last reading of a page (form fields + screenshot) per environment and address,
      -- replaced by every run or manual reading. \`data\` is the page inspection as JSON.
      CREATE TABLE page_snapshots (
        environment_id TEXT NOT NULL REFERENCES environments(id) ON DELETE CASCADE,
        url TEXT NOT NULL,
        data TEXT NOT NULL,
        captured_at TEXT NOT NULL,
        PRIMARY KEY (environment_id, url)
      );
    `,
  },
  {
    version: 6,
    name: 'run_step_detail',
    sql: `
      -- JSON { expected, actual } of a failed assertion. Never contains secret values.
      ALTER TABLE workflow_run_steps ADD COLUMN detail TEXT;
    `,
  },
  {
    version: 7,
    name: 'run_requests',
    sql: `
      -- Network requests seen during a run: no headers, no bodies, credentials in URLs hidden.
      CREATE TABLE run_requests (
        run_id TEXT NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
        position INTEGER NOT NULL CHECK (position >= 0),
        method TEXT NOT NULL,
        url TEXT NOT NULL,
        resource_type TEXT NOT NULL,
        status INTEGER,
        duration_ms INTEGER,
        failed INTEGER NOT NULL CHECK (failed IN (0, 1)),
        PRIMARY KEY (run_id, position)
      );
      -- Requests dropped because the per-run limit was reached.
      ALTER TABLE workflow_runs ADD COLUMN dropped_requests INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    version: 8,
    name: 'workflow_datasets',
    sql: `
      -- One table of values per workflow; each row feeds one run. Plain text, never secrets.
      CREATE TABLE workflow_datasets (
        workflow_id TEXT PRIMARY KEY REFERENCES workflows(id) ON DELETE CASCADE,
        columns TEXT NOT NULL,
        rows TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      -- Runs started together for the rows of a dataset share a batch id.
      ALTER TABLE workflow_runs ADD COLUMN batch_id TEXT;
      ALTER TABLE workflow_runs ADD COLUMN dataset_row INTEGER;
    `,
  },
  {
    version: 9,
    name: 'archive',
    sql: `
      -- An archived entity is hidden by default and cannot run; nothing is deleted.
      ALTER TABLE projects ADD COLUMN archived_at TEXT;
      ALTER TABLE environments ADD COLUMN archived_at TEXT;
      ALTER TABLE workflows ADD COLUMN archived_at TEXT;
    `,
  },
  {
    version: 10,
    name: 'workflow_folders',
    sql: `
      -- Folders group a project's recordings; they nest (the engine limits the depth).
      CREATE TABLE workflow_folders (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        parent_id TEXT REFERENCES workflow_folders(id) ON DELETE SET NULL,
        name TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX workflow_folders_project ON workflow_folders (project_id);
      ALTER TABLE workflows ADD COLUMN folder_id TEXT REFERENCES workflow_folders(id) ON DELETE SET NULL;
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
