import { RpcMethod } from '@vibetesting/contracts';
import { toWorkflowResource, toWorkflowSummaryResource } from '../resources/workflow-resource.ts';
import type { HandlerMap } from '../rpc/handler.ts';
import type { StepShotStore } from '../services/step-shot-store.ts';
import type { WorkflowDetails, WorkflowService } from '../services/workflow-service.ts';

type WorkflowHandlers = Pick<
  HandlerMap,
  | typeof RpcMethod.WorkflowsList
  | typeof RpcMethod.WorkflowsGet
  | typeof RpcMethod.WorkflowsCreate
  | typeof RpcMethod.WorkflowsUpdate
  | typeof RpcMethod.WorkflowsDelete
  | typeof RpcMethod.WorkflowsStepShot
>;

export function createWorkflowHandlers(
  workflows: WorkflowService,
  shots: StepShotStore,
): WorkflowHandlers {
  const resource = (details: WorkflowDetails) =>
    toWorkflowResource(details, shots.list('step-shots', details.record.id));

  return {
    /** @rpc workflows.list */
    [RpcMethod.WorkflowsList]: ({ projectId }) => ({
      result: workflows.listByProject(projectId).map(toWorkflowSummaryResource),
    }),

    /** @rpc workflows.get */
    [RpcMethod.WorkflowsGet]: ({ id }) => ({ result: resource(workflows.get(id)) }),

    /** @rpc workflows.create */
    [RpcMethod.WorkflowsCreate]: ({ recordingId, ...data }) => {
      const details = workflows.create(data);
      if (recordingId) {
        const kept = new Set(details.workflow.steps.map(({ id }) => id));
        shots.adopt(recordingId, details.record.id, kept);
      }
      return { result: resource(details) };
    },

    /** @rpc workflows.update */
    [RpcMethod.WorkflowsUpdate]: ({ id, ...data }) => ({
      result: resource(workflows.update(id, { id, ...data })),
    }),

    /** @rpc workflows.step_shot */
    [RpcMethod.WorkflowsStepShot]: ({ workflowId, stepId }) => ({
      result: shots.read('step-shots', workflowId, stepId),
    }),

    /** @rpc workflows.delete */
    [RpcMethod.WorkflowsDelete]: ({ id }) => {
      const record = workflows.delete(workflows.get(id));
      return { result: { id: record.id } };
    },
  };
}
