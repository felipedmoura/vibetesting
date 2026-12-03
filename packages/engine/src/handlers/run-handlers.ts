import { RpcMethod } from '@vibetesting/contracts';
import type { HandlerMap } from '../rpc/handler.ts';
import type { RunService } from '../services/run-service.ts';

type RunHandlers = Pick<
  HandlerMap,
  | typeof RpcMethod.RunsList
  | typeof RpcMethod.RunsGet
  | typeof RpcMethod.RunsStart
  | typeof RpcMethod.RunsCancel
  | typeof RpcMethod.RunsEvidence
  | typeof RpcMethod.RunsRequests
>;

export function createRunHandlers(runs: RunService): RunHandlers {
  return {
    /** @rpc runs.list */
    [RpcMethod.RunsList]: ({ workflowId }) => ({ result: runs.list(workflowId) }),

    /** @rpc runs.get */
    [RpcMethod.RunsGet]: ({ id }) => ({ result: runs.get(id) }),

    /** @rpc runs.start */
    [RpcMethod.RunsStart]: async ({ workflowId, headless, useDataset }) => ({
      result: await runs.start(workflowId, headless, useDataset),
    }),

    /** @rpc runs.cancel */
    [RpcMethod.RunsCancel]: async ({ id }) => ({ result: await runs.cancel(id) }),

    /** @rpc runs.evidence */
    [RpcMethod.RunsEvidence]: ({ runId, stepId }) => ({ result: runs.evidence(runId, stepId) }),

    /** @rpc runs.requests */
    [RpcMethod.RunsRequests]: ({ id }) => ({ result: runs.requests(id) }),
  };
}
