import { RpcMethod } from '@vibetesting/contracts';
import type { HandlerMap } from '../rpc/handler.ts';
import type { RecorderService } from '../services/recorder-service.ts';

type RecorderHandlers = Pick<
  HandlerMap,
  typeof RpcMethod.RecorderStatus | typeof RpcMethod.RecorderStart | typeof RpcMethod.RecorderStop
>;

export function createRecorderHandlers(recorder: RecorderService): RecorderHandlers {
  return {
    /** @rpc recorder.status */
    [RpcMethod.RecorderStatus]: () => ({ result: recorder.state() }),

    /** @rpc recorder.start */
    [RpcMethod.RecorderStart]: async ({ environmentId }) => ({
      result: await recorder.start(environmentId),
    }),

    /** @rpc recorder.stop */
    [RpcMethod.RecorderStop]: async () => ({ result: await recorder.stop() }),
  };
}
