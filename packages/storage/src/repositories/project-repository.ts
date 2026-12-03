import type { Database } from '../database.ts';
import type { Project } from '../entities.ts';

interface ProjectRow extends Record<string, unknown> {
  id: string;
  name: string;
  description: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectWithEnvironmentCount {
  project: Project;
  environmentCount: number;
}

export type ProjectColumns = Partial<Pick<Project, 'name' | 'description'>>;

const columnNames: Record<keyof ProjectColumns, string> = {
  name: 'name',
  description: 'description',
};

function toProject(row: ProjectRow): Project {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class ProjectRepository {
  constructor(private readonly database: Database) {}

  findById(id: string): Project | undefined {
    const row = this.database.get<ProjectRow>('SELECT * FROM projects WHERE id = :id', { id });
    return row ? toProject(row) : undefined;
  }

  /** All projects with their environment count, most recently updated first. */
  listWithEnvironmentCount(): ProjectWithEnvironmentCount[] {
    return this.database
      .all<ProjectRow & { environment_count: number }>(
        `SELECT p.*, (SELECT COUNT(*) FROM environments e WHERE e.project_id = p.id) AS environment_count
         FROM projects p
         ORDER BY p.updated_at DESC, p.name ASC`,
      )
      .map((row) => ({ project: toProject(row), environmentCount: Number(row.environment_count) }));
  }

  countEnvironments(id: string): number {
    const row = this.database.get<{ total: number }>(
      'SELECT COUNT(*) AS total FROM environments WHERE project_id = :id',
      { id },
    );
    return Number(row?.total ?? 0);
  }

  insert(project: Project): void {
    this.database.run(
      `INSERT INTO projects (id, name, description, archived_at, created_at, updated_at)
       VALUES (:id, :name, :description, :archivedAt, :createdAt, :updatedAt)`,
      { ...project },
    );
  }

  update(id: string, columns: ProjectColumns, updatedAt: string): void {
    const entries = Object.entries(columns) as [keyof ProjectColumns, string | null][];
    if (entries.length === 0) {
      return;
    }
    const assignments = entries.map(([key]) => `${columnNames[key]} = :${key}`).join(', ');
    this.database.run(
      `UPDATE projects SET ${assignments}, updated_at = :updatedAt WHERE id = :id`,
      {
        ...Object.fromEntries(entries),
        updatedAt,
        id,
      },
    );
  }

  setArchived(id: string, archivedAt: string | null): void {
    this.database.run('UPDATE projects SET archived_at = :archivedAt WHERE id = :id', {
      id,
      archivedAt,
    });
  }

  /** Environments and variables are removed by ON DELETE CASCADE. */
  delete(id: string): void {
    this.database.run('DELETE FROM projects WHERE id = :id', { id });
  }
}
