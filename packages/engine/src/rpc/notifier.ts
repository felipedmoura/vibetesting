import type { RpcNotification, RpcNotificationPayloads } from '@vibetesting/contracts';

/** Pushes engine-initiated notifications to the desktop shell. */
export interface Notifier {
  notify<N extends RpcNotification>(method: N, params: RpcNotificationPayloads[N]): void;
}
