import type { Database } from '../database.ts';
import type { WorkflowFolder } from '../entities.ts';

interface FolderRow extends Record<string, unknown> {
  id: string;
  project_id: string;
  parent_id: string | null;
  name: string;
  created_at: string;
  updated_at: string;
}

function toFolder(row: FolderRow): WorkflowFolder {
  return {
    id: row.id,
    projectId: row.project_id,
    parentId: row.parent_id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class WorkflowFolderRepository {
  constructor(private readonly database: Database) {}

  findById(id: string): WorkflowFolder | undefined {
    const row = this.database.get<FolderRow>('SELECT * FROM workflow_folders WHERE id = :id', {
      id,
    });
    return row ? toFolder(row) : undefined;
  }

  listByProject(projectId: string): WorkflowFolder[] {
    return this.database
      .all<FolderRow>(
        'SELECT * FROM workflow_folders WHERE project_id = :projectId ORDER BY name COLLATE NOCASE ASC',
        { projectId },
      )
      .map(toFolder);
  }

  insert(folder: WorkflowFolder): void {
    this.database.run(
      `INSERT INTO workflow_folders (id, project_id, parent_id, name, created_at, updated_at)
       VALUES (:id, :projectId, :parentId, :name, :createdAt, :updatedAt)`,
      { ...folder },
    );
  }

  update(
    id: string,
    columns: { name?: string; parentId?: string | null },
    updatedAt: string,
  ): void {
    if (columns.name !== undefined) {
      this.database.run(
        'UPDATE workflow_folders SET name = :name, updated_at = :updatedAt WHERE id = :id',
        { id, name: columns.name, updatedAt },
      );
    }
    if (columns.parentId !== undefined) {
      this.database.run(
        'UPDATE workflow_folders SET parent_id = :parentId, updated_at = :updatedAt WHERE id = :id',
        { id, parentId: columns.parentId, updatedAt },
      );
    }
  }

  /** Moves the sub-folders of a folder to another parent (or the root). */
  moveChildren(from: string, to: string | null): void {
    this.database.run('UPDATE workflow_folders SET parent_id = :to WHERE parent_id = :from', {
      from,
      to,
    });
  }

  delete(id: string): void {
    this.database.run('DELETE FROM workflow_folders WHERE id = :id', { id });
  }
}
