import type { Database } from '../database.ts';
import type { WorkflowVersion } from '../entities.ts';

interface VersionRow extends Record<string, unknown> {
  id: string;
  workflow_id: string;
  version: number;
  dsl_json: string;
  created_at: string;
}

function toVersion(row: VersionRow): WorkflowVersion {
  return {
    id: row.id,
    workflowId: row.workflow_id,
    version: row.version,
    dslJson: row.dsl_json,
    createdAt: row.created_at,
  };
}

/** Versions are append-only: there is no update. */
export class WorkflowVersionRepository {
  constructor(private readonly database: Database) {}

  findLatest(workflowId: string): WorkflowVersion | undefined {
    const row = this.database.get<VersionRow>(
      'SELECT * FROM workflow_versions WHERE workflow_id = :workflowId ORDER BY version DESC LIMIT 1',
      { workflowId },
    );
    return row ? toVersion(row) : undefined;
  }

  find(workflowId: string, version: number): WorkflowVersion | undefined {
    const row = this.database.get<VersionRow>(
      'SELECT * FROM workflow_versions WHERE workflow_id = :workflowId AND version = :version',
      { workflowId, version },
    );
    return row ? toVersion(row) : undefined;
  }

  listByWorkflow(workflowId: string): WorkflowVersion[] {
    return this.database
      .all<VersionRow>(
        'SELECT * FROM workflow_versions WHERE workflow_id = :workflowId ORDER BY version DESC',
        { workflowId },
      )
      .map(toVersion);
  }

  /** Appends the next version number (1 for the first save) and returns it. */
  append(workflowId: string, id: string, dslJson: string, createdAt: string): WorkflowVersion {
    const version = (this.findLatest(workflowId)?.version ?? 0) + 1;
    this.database.run(
      `INSERT INTO workflow_versions (id, workflow_id, version, dsl_json, created_at)
       VALUES (:id, :workflowId, :version, :dslJson, :createdAt)`,
      { id, workflowId, version, dslJson, createdAt },
    );
    return { id, workflowId, version, dslJson, createdAt };
  }
}
