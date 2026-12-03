import { RpcMethod } from '@vibetesting/contracts';
import type { HandlerMap } from '../rpc/handler.ts';
import type { ArchiveService } from '../services/archive-service.ts';

type ArchiveHandlers = Pick<HandlerMap, typeof RpcMethod.ArchiveSet>;

export function createArchiveHandlers(archive: ArchiveService): ArchiveHandlers {
  return {
    /** @rpc archive.set */
    [RpcMethod.ArchiveSet]: (data) => ({ result: archive.set(data) }),
  };
}
