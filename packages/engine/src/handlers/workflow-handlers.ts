import { RpcMethod } from '@vibetesting/contracts';
import { toWorkflowResource, toWorkflowSummaryResource } from '../resources/workflow-resource.ts';
import type { HandlerMap } from '../rpc/handler.ts';
import type { WorkflowService } from '../services/workflow-service.ts';

type WorkflowHandlers = Pick<
  HandlerMap,
  | typeof RpcMethod.WorkflowsList
  | typeof RpcMethod.WorkflowsGet
  | typeof RpcMethod.WorkflowsCreate
  | typeof RpcMethod.WorkflowsUpdate
  | typeof RpcMethod.WorkflowsDelete
>;

export function createWorkflowHandlers(workflows: WorkflowService): WorkflowHandlers {
  return {
    /** @rpc workflows.list */
    [RpcMethod.WorkflowsList]: ({ projectId }) => ({
      result: workflows.listByProject(projectId).map(toWorkflowSummaryResource),
    }),

    /** @rpc workflows.get */
    [RpcMethod.WorkflowsGet]: ({ id }) => ({ result: toWorkflowResource(workflows.get(id)) }),

    /** @rpc workflows.create */
    [RpcMethod.WorkflowsCreate]: (params) => ({
      result: toWorkflowResource(workflows.create(params)),
    }),

    /** @rpc workflows.update */
    [RpcMethod.WorkflowsUpdate]: ({ id, ...data }) => ({
      result: toWorkflowResource(workflows.update(id, { id, ...data })),
    }),

    /** @rpc workflows.delete */
    [RpcMethod.WorkflowsDelete]: ({ id }) => {
      const record = workflows.delete(workflows.get(id));
      return { result: { id: record.id } };
    },
  };
}
