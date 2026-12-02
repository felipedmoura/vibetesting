import { RpcMethod } from '@vibetesting/contracts';
import type { HandlerMap } from '../rpc/handler.ts';
import type { BrowserService } from '../services/browser-service.ts';

type BrowserHandlers = Pick<
  HandlerMap,
  | typeof RpcMethod.BrowserStatus
  | typeof RpcMethod.BrowserInstall
  | typeof RpcMethod.BrowserLaunch
  | typeof RpcMethod.BrowserClose
>;

export function createBrowserHandlers(browser: BrowserService): BrowserHandlers {
  return {
    [RpcMethod.BrowserStatus]: async () => ({ result: await browser.state() }),
    [RpcMethod.BrowserInstall]: async () => ({ result: await browser.install() }),
    [RpcMethod.BrowserLaunch]: async ({ environmentId }) => ({
      result: await browser.launch(environmentId),
    }),
    [RpcMethod.BrowserClose]: async () => ({ result: await browser.close() }),
  };
}
