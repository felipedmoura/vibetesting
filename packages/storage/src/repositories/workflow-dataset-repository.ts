import type { Database } from '../database.ts';
import type { WorkflowDataset } from '../entities.ts';

interface DatasetRow extends Record<string, unknown> {
  workflow_id: string;
  columns: string;
  rows: string;
  updated_at: string;
}

export class WorkflowDatasetRepository {
  constructor(private readonly database: Database) {}

  find(workflowId: string): WorkflowDataset | undefined {
    const row = this.database.get<DatasetRow>(
      'SELECT * FROM workflow_datasets WHERE workflow_id = :workflowId',
      { workflowId },
    );
    return row
      ? {
          workflowId: row.workflow_id,
          columns: JSON.parse(row.columns) as string[],
          rows: JSON.parse(row.rows) as string[][],
          updatedAt: row.updated_at,
        }
      : undefined;
  }

  save(dataset: WorkflowDataset): void {
    this.database.run(
      `INSERT INTO workflow_datasets (workflow_id, columns, rows, updated_at)
       VALUES (:workflowId, :columns, :rows, :updatedAt)
       ON CONFLICT (workflow_id)
       DO UPDATE SET columns = excluded.columns, rows = excluded.rows, updated_at = excluded.updated_at`,
      {
        workflowId: dataset.workflowId,
        columns: JSON.stringify(dataset.columns),
        rows: JSON.stringify(dataset.rows),
        updatedAt: dataset.updatedAt,
      },
    );
  }

  delete(workflowId: string): void {
    this.database.run('DELETE FROM workflow_datasets WHERE workflow_id = :workflowId', {
      workflowId,
    });
  }
}
