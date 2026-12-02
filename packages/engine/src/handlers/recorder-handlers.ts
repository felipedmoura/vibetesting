import { RpcMethod } from '@vibetesting/contracts';
import type { HandlerMap } from '../rpc/handler.ts';
import type { StepShotStore } from '../services/step-shot-store.ts';
import type { RecorderService } from '../services/recorder-service.ts';

type RecorderHandlers = Pick<
  HandlerMap,
  | typeof RpcMethod.RecorderStatus
  | typeof RpcMethod.RecorderStart
  | typeof RpcMethod.RecorderStop
  | typeof RpcMethod.RecorderStepShot
>;

export function createRecorderHandlers(
  recorder: RecorderService,
  shots: StepShotStore,
): RecorderHandlers {
  return {
    /** @rpc recorder.status */
    [RpcMethod.RecorderStatus]: () => ({ result: recorder.state() }),

    /** @rpc recorder.start */
    [RpcMethod.RecorderStart]: async ({ environmentId }) => ({
      result: await recorder.start(environmentId),
    }),

    /** @rpc recorder.stop */
    [RpcMethod.RecorderStop]: async () => ({ result: await recorder.stop() }),

    /** @rpc recorder.step_shot */
    [RpcMethod.RecorderStepShot]: ({ recordingId, stepId }) => ({
      result: shots.read('recordings', recordingId, stepId),
    }),
  };
}
