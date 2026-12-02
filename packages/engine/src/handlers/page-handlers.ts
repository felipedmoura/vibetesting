import { RpcMethod } from '@vibetesting/contracts';
import type { HandlerMap } from '../rpc/handler.ts';
import type { PageInspectorService } from '../services/page-inspector-service.ts';

type PageHandlers = Pick<HandlerMap, typeof RpcMethod.PagesInspect>;

export function createPageHandlers(inspector: PageInspectorService): PageHandlers {
  return {
    /** @rpc pages.inspect */
    [RpcMethod.PagesInspect]: async ({ environmentId, url }) => ({
      result: await inspector.inspect(environmentId, url),
    }),
  };
}
