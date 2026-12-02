import type { Database } from '../database.ts';
import type { EnvironmentVariable } from '../entities.ts';

interface EnvironmentVariableRow extends Record<string, unknown> {
  id: string;
  environment_id: string;
  name: string;
  value: string | null;
  is_secret: number;
  secret_ref: string | null;
  created_at: string;
  updated_at: string;
}

export type EnvironmentVariableColumns = Pick<
  EnvironmentVariable,
  'value' | 'isSecret' | 'secretRef'
>;

function toVariable(row: EnvironmentVariableRow): EnvironmentVariable {
  return {
    id: row.id,
    environmentId: row.environment_id,
    name: row.name,
    value: row.value,
    isSecret: row.is_secret === 1,
    secretRef: row.secret_ref,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class EnvironmentVariableRepository {
  constructor(private readonly database: Database) {}

  findById(id: string): EnvironmentVariable | undefined {
    const row = this.database.get<EnvironmentVariableRow>(
      'SELECT * FROM environment_variables WHERE id = :id',
      { id },
    );
    return row ? toVariable(row) : undefined;
  }

  findByEnvironmentAndName(environmentId: string, name: string): EnvironmentVariable | undefined {
    const row = this.database.get<EnvironmentVariableRow>(
      'SELECT * FROM environment_variables WHERE environment_id = :environmentId AND name = :name',
      { environmentId, name },
    );
    return row ? toVariable(row) : undefined;
  }

  /** Variables of several environments in one query, grouped by environment id. */
  listByEnvironments(environmentIds: string[]): Map<string, EnvironmentVariable[]> {
    const grouped = new Map<string, EnvironmentVariable[]>(environmentIds.map((id) => [id, []]));
    if (environmentIds.length === 0) {
      return grouped;
    }
    const placeholders = environmentIds.map((_, index) => `:id${index}`).join(', ');
    const parameters = Object.fromEntries(environmentIds.map((id, index) => [`id${index}`, id]));
    const rows = this.database.all<EnvironmentVariableRow>(
      `SELECT * FROM environment_variables WHERE environment_id IN (${placeholders}) ORDER BY name ASC`,
      parameters,
    );
    for (const row of rows) {
      grouped.get(row.environment_id)?.push(toVariable(row));
    }
    return grouped;
  }

  listSecretRefsByEnvironment(environmentId: string): string[] {
    return this.database
      .all<{ secret_ref: string }>(
        `SELECT secret_ref FROM environment_variables
         WHERE environment_id = :environmentId AND secret_ref IS NOT NULL`,
        { environmentId },
      )
      .map((row) => row.secret_ref);
  }

  listSecretRefsByProject(projectId: string): string[] {
    return this.database
      .all<{ secret_ref: string }>(
        `SELECT v.secret_ref FROM environment_variables v
         JOIN environments e ON e.id = v.environment_id
         WHERE e.project_id = :projectId AND v.secret_ref IS NOT NULL`,
        { projectId },
      )
      .map((row) => row.secret_ref);
  }

  insert(variable: EnvironmentVariable): void {
    this.database.run(
      `INSERT INTO environment_variables
         (id, environment_id, name, value, is_secret, secret_ref, created_at, updated_at)
       VALUES (:id, :environmentId, :name, :value, :isSecret, :secretRef, :createdAt, :updatedAt)`,
      { ...variable, isSecret: variable.isSecret ? 1 : 0 },
    );
  }

  update(id: string, columns: EnvironmentVariableColumns, updatedAt: string): void {
    this.database.run(
      `UPDATE environment_variables
       SET value = :value, is_secret = :isSecret, secret_ref = :secretRef, updated_at = :updatedAt
       WHERE id = :id`,
      { ...columns, isSecret: columns.isSecret ? 1 : 0, updatedAt, id },
    );
  }

  delete(id: string): void {
    this.database.run('DELETE FROM environment_variables WHERE id = :id', { id });
  }
}
