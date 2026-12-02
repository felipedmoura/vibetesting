import { RpcMethod } from '@vibetesting/contracts';
import { schemaVersion } from '@vibetesting/storage';
import packageJson from '../../package.json' with { type: 'json' };
import type { HandlerMap } from '../rpc/handler.ts';
import type { SettingsService } from '../services/settings-service.ts';

type SystemHandlers = Pick<
  HandlerMap,
  typeof RpcMethod.SystemPing | typeof RpcMethod.SettingsGet | typeof RpcMethod.SettingsUpdate
>;

export function createSystemHandlers(settings: SettingsService): SystemHandlers {
  return {
    [RpcMethod.SystemPing]: () => ({
      result: {
        engineVersion: packageJson.version,
        nodeVersion: process.versions.node,
        schemaVersion,
      },
    }),
    [RpcMethod.SettingsGet]: () => ({ result: settings.get() }),
    [RpcMethod.SettingsUpdate]: (params) => ({ result: settings.update(params) }),
  };
}
