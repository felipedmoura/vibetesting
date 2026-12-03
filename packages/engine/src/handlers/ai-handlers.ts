import { RpcMethod } from '@vibetesting/contracts';
import type { HandlerMap } from '../rpc/handler.ts';
import type { AiBuilderService } from '../services/ai-builder-service.ts';
import type { AiSettingsService } from '../services/ai-settings-service.ts';

type AiHandlers = Pick<
  HandlerMap,
  | typeof RpcMethod.AiSettingsGet
  | typeof RpcMethod.AiSettingsUpdate
  | typeof RpcMethod.AiTest
  | typeof RpcMethod.AiDraft
  | typeof RpcMethod.AiCancel
>;

export function createAiHandlers(
  settings: AiSettingsService,
  builder: AiBuilderService,
): AiHandlers {
  return {
    /** @rpc ai.settings.get */
    [RpcMethod.AiSettingsGet]: () => ({ result: settings.get() }),
    /** @rpc ai.settings.update */
    [RpcMethod.AiSettingsUpdate]: (params) => ({ result: settings.update(params) }),
    /** @rpc ai.test */
    [RpcMethod.AiTest]: async () => ({ result: await builder.test() }),
    /** @rpc ai.draft */
    [RpcMethod.AiDraft]: async (params) => ({ result: await builder.draft(params) }),
    /** @rpc ai.cancel */
    [RpcMethod.AiCancel]: () => ({ result: builder.cancel() }),
  };
}
