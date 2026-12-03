import type { DatasetResource, SetWorkflowDatasetData } from '@vibetesting/contracts';
import type { Database, WorkflowDatasetRepository } from '@vibetesting/storage';
import type { Clock } from '../clock.ts';
import type { EventBus } from '../events/event-bus.ts';
import type { WorkflowService } from './workflow-service.ts';

/** The table of values a workflow is run with, one run per row. */
export class DatasetService {
  constructor(
    private readonly database: Database,
    private readonly workflows: WorkflowService,
    private readonly datasets: WorkflowDatasetRepository,
    private readonly events: EventBus,
    private readonly clock: Clock,
  ) {}

  get(workflowId: string): DatasetResource {
    this.workflows.get(workflowId);
    const dataset = this.datasets.find(workflowId);
    return { columns: dataset?.columns ?? [], rows: dataset?.rows ?? [] };
  }

  /** Replaces the dataset; no columns removes it. Values were validated with the request. */
  set(data: SetWorkflowDatasetData): DatasetResource {
    const { record } = this.workflows.get(data.id);
    return this.database.transaction(() => {
      if (data.columns.length === 0) {
        this.datasets.delete(record.id);
      } else {
        this.datasets.save({
          workflowId: record.id,
          columns: data.columns,
          rows: data.rows,
          updatedAt: this.clock.now(),
        });
      }
      this.events.dispatch({
        type: 'WorkflowDatasetUpdated',
        workflow: record,
        columns: data.columns,
        rowCount: data.columns.length === 0 ? 0 : data.rows.length,
      });
      return this.get(record.id);
    });
  }
}
