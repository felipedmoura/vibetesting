/** Notifications pushed by the engine without a request (no `id`). */
export const RpcNotification = {
  BrowserStateChanged: 'browser.state_changed',
  BrowserInstallProgress: 'browser.install_progress',
} as const;

export type RpcNotification = (typeof RpcNotification)[keyof typeof RpcNotification];
