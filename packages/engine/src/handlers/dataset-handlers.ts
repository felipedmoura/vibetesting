import { RpcMethod } from '@vibetesting/contracts';
import type { HandlerMap } from '../rpc/handler.ts';
import type { DatasetService } from '../services/dataset-service.ts';

type DatasetHandlers = Pick<
  HandlerMap,
  typeof RpcMethod.WorkflowsDatasetGet | typeof RpcMethod.WorkflowsDatasetSet
>;

export function createDatasetHandlers(datasets: DatasetService): DatasetHandlers {
  return {
    /** @rpc workflows.dataset.get */
    [RpcMethod.WorkflowsDatasetGet]: ({ id }) => ({ result: datasets.get(id) }),

    /** @rpc workflows.dataset.set */
    [RpcMethod.WorkflowsDatasetSet]: (params) => ({ result: datasets.set(params) }),
  };
}
