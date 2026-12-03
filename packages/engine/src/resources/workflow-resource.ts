import type { WorkflowResource, WorkflowSummaryResource } from '@vibetesting/contracts';
import type { WorkflowDetails } from '../services/workflow-service.ts';

export function toWorkflowSummaryResource({
  record,
  version,
  workflow,
}: WorkflowDetails): WorkflowSummaryResource {
  return {
    id: record.id,
    projectId: record.projectId,
    environmentId: record.environmentId,
    name: record.name,
    latestVersion: version.version,
    stepCount: workflow.steps.length,
    folderId: record.folderId,
    archivedAt: record.archivedAt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function toWorkflowResource(
  details: WorkflowDetails,
  stepShots: string[],
): WorkflowResource {
  return { ...toWorkflowSummaryResource(details), workflow: details.workflow, stepShots };
}
