import type { Database } from '../database.ts';
import type { WorkflowRecord } from '../entities.ts';

interface WorkflowRow extends Record<string, unknown> {
  id: string;
  project_id: string;
  environment_id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

function toWorkflow(row: WorkflowRow): WorkflowRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    environmentId: row.environment_id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class WorkflowRepository {
  constructor(private readonly database: Database) {}

  /** Ids of every workflow, to tell stored files of existing ones from leftovers. */
  listIds(): string[] {
    return this.database.all<{ id: string }>('SELECT id FROM workflows').map(({ id }) => id);
  }

  findById(id: string): WorkflowRecord | undefined {
    const row = this.database.get<WorkflowRow>('SELECT * FROM workflows WHERE id = :id', { id });
    return row ? toWorkflow(row) : undefined;
  }

  findByProjectAndName(projectId: string, name: string): WorkflowRecord | undefined {
    const row = this.database.get<WorkflowRow>(
      'SELECT * FROM workflows WHERE project_id = :projectId AND name = :name',
      { projectId, name },
    );
    return row ? toWorkflow(row) : undefined;
  }

  listByProject(projectId: string): WorkflowRecord[] {
    return this.database
      .all<WorkflowRow>(
        'SELECT * FROM workflows WHERE project_id = :projectId ORDER BY created_at ASC, name ASC',
        { projectId },
      )
      .map(toWorkflow);
  }

  insert(workflow: WorkflowRecord): void {
    this.database.run(
      `INSERT INTO workflows (id, project_id, environment_id, name, created_at, updated_at)
       VALUES (:id, :projectId, :environmentId, :name, :createdAt, :updatedAt)`,
      { ...workflow },
    );
  }

  updateName(id: string, name: string, updatedAt: string): void {
    this.database.run('UPDATE workflows SET name = :name, updated_at = :updatedAt WHERE id = :id', {
      id,
      name,
      updatedAt,
    });
  }

  /** Marks the workflow as modified (a new version was saved). */
  touch(id: string, updatedAt: string): void {
    this.database.run('UPDATE workflows SET updated_at = :updatedAt WHERE id = :id', {
      id,
      updatedAt,
    });
  }

  delete(id: string): void {
    this.database.run('DELETE FROM workflows WHERE id = :id', { id });
  }
}
