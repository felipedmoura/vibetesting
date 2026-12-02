import type { RpcMethod, RpcParsedParams, RpcResult } from '@vibetesting/contracts';

export interface HandlerOutcome<M extends RpcMethod> {
  result: RpcResult<M>;
  /** Keychain references the shell must delete (see docs/ipc-protocol.md). */
  releasedSecretRefs?: string[];
}

/**
 * A handler is the engine's controller: it receives already-validated params,
 * delegates to a service and maps the outcome to a resource. No business rules.
 */
export type Handler<M extends RpcMethod> = (
  params: RpcParsedParams<M>,
) => HandlerOutcome<M> | Promise<HandlerOutcome<M>>;

export type HandlerMap = { [M in RpcMethod]: Handler<M> };
