import type { EnvironmentKind } from '@vibetesting/contracts';
import type { Database } from '../database.ts';
import type { Environment } from '../entities.ts';

interface EnvironmentRow extends Record<string, unknown> {
  id: string;
  project_id: string;
  name: string;
  kind: string;
  base_url: string;
  allowed_domains: string;
  restrict_navigation: number;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export type EnvironmentColumns = Partial<
  Pick<Environment, 'name' | 'kind' | 'baseUrl' | 'allowedDomains' | 'restrictNavigation'>
>;

const columnNames: Record<keyof EnvironmentColumns, string> = {
  name: 'name',
  kind: 'kind',
  baseUrl: 'base_url',
  allowedDomains: 'allowed_domains',
  restrictNavigation: 'restrict_navigation',
};

function toEnvironment(row: EnvironmentRow): Environment {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    kind: row.kind as EnvironmentKind,
    baseUrl: row.base_url,
    allowedDomains: JSON.parse(row.allowed_domains) as string[],
    restrictNavigation: row.restrict_navigation === 1,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class EnvironmentRepository {
  constructor(private readonly database: Database) {}

  findById(id: string): Environment | undefined {
    const row = this.database.get<EnvironmentRow>('SELECT * FROM environments WHERE id = :id', {
      id,
    });
    return row ? toEnvironment(row) : undefined;
  }

  findByProjectAndName(projectId: string, name: string): Environment | undefined {
    const row = this.database.get<EnvironmentRow>(
      'SELECT * FROM environments WHERE project_id = :projectId AND name = :name',
      { projectId, name },
    );
    return row ? toEnvironment(row) : undefined;
  }

  listByProject(projectId: string): Environment[] {
    return this.database
      .all<EnvironmentRow>(
        'SELECT * FROM environments WHERE project_id = :projectId ORDER BY created_at ASC, name ASC',
        { projectId },
      )
      .map(toEnvironment);
  }

  setArchived(id: string, archivedAt: string | null): void {
    this.database.run('UPDATE environments SET archived_at = :archivedAt WHERE id = :id', {
      id,
      archivedAt,
    });
  }

  insert(environment: Environment): void {
    this.database.run(
      `INSERT INTO environments (id, project_id, name, kind, base_url, allowed_domains, restrict_navigation, archived_at, created_at, updated_at)
       VALUES (:id, :projectId, :name, :kind, :baseUrl, :allowedDomains, :restrictNavigation, :archivedAt, :createdAt, :updatedAt)`,
      {
        ...environment,
        allowedDomains: JSON.stringify(environment.allowedDomains),
        restrictNavigation: environment.restrictNavigation ? 1 : 0,
      },
    );
  }

  update(id: string, columns: EnvironmentColumns, updatedAt: string): void {
    const entries = Object.entries(columns) as [keyof EnvironmentColumns, unknown][];
    if (entries.length === 0) {
      return;
    }
    const assignments = entries.map(([key]) => `${columnNames[key]} = :${key}`).join(', ');
    const values = Object.fromEntries(
      entries.map(([key, value]) => [
        key,
        Array.isArray(value)
          ? JSON.stringify(value)
          : typeof value === 'boolean'
            ? Number(value)
            : value,
      ]),
    ) as Record<string, string | number>;
    this.database.run(
      `UPDATE environments SET ${assignments}, updated_at = :updatedAt WHERE id = :id`,
      { ...values, updatedAt, id },
    );
  }

  delete(id: string): void {
    this.database.run('DELETE FROM environments WHERE id = :id', { id });
  }
}
