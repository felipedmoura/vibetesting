import { RpcMethod } from '@vibetesting/contracts';
import type { HandlerMap } from '../rpc/handler.ts';
import type { PageInspectorService } from '../services/page-inspector-service.ts';

type PageHandlers = Pick<
  HandlerMap,
  typeof RpcMethod.PagesInspect | typeof RpcMethod.PagesSnapshot
>;

export function createPageHandlers(inspector: PageInspectorService): PageHandlers {
  return {
    /** @rpc pages.inspect */
    [RpcMethod.PagesInspect]: async ({ environmentId, url }) => ({
      result: await inspector.inspect(environmentId, url),
    }),
    /** @rpc pages.snapshot */
    [RpcMethod.PagesSnapshot]: ({ environmentId, url }) =>
      Promise.resolve({ result: inspector.snapshot(environmentId, url) }),
  };
}
