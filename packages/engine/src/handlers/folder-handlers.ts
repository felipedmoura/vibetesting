import { RpcMethod, type FolderResource } from '@vibetesting/contracts';
import type { WorkflowFolder } from '@vibetesting/storage';
import type { HandlerMap } from '../rpc/handler.ts';
import type { FolderService } from '../services/folder-service.ts';

type FolderHandlers = Pick<
  HandlerMap,
  | typeof RpcMethod.FoldersList
  | typeof RpcMethod.FoldersCreate
  | typeof RpcMethod.FoldersUpdate
  | typeof RpcMethod.FoldersDelete
>;

const toResource = (folder: WorkflowFolder): FolderResource => ({ ...folder });

export function createFolderHandlers(folders: FolderService): FolderHandlers {
  return {
    /** @rpc folders.list */
    [RpcMethod.FoldersList]: ({ projectId }) => ({
      result: folders.list(projectId).map(toResource),
    }),

    /** @rpc folders.create */
    [RpcMethod.FoldersCreate]: (data) => ({ result: toResource(folders.create(data)) }),

    /** @rpc folders.update */
    [RpcMethod.FoldersUpdate]: (data) => ({ result: toResource(folders.update(data)) }),

    /** @rpc folders.delete */
    [RpcMethod.FoldersDelete]: ({ id }) => {
      folders.delete(id);
      return { result: {} };
    },
  };
}
