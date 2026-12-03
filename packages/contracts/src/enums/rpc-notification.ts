/** Notifications pushed by the engine without a request (no `id`). */
export const RpcNotification = {
  BrowserStateChanged: 'browser.state_changed',
  BrowserInstallProgress: 'browser.install_progress',
  BrowserNavigationBlocked: 'browser.navigation_blocked',
  RunStateChanged: 'run.state_changed',
  RunStepFinished: 'run.step_finished',
  RecorderStateChanged: 'recorder.state_changed',
  RecorderStepAdded: 'recorder.step_added',
  RecorderStepReplaced: 'recorder.step_replaced',
  RecorderWarning: 'recorder.warning',
  AiProgress: 'ai.progress',
} as const;

export type RpcNotification = (typeof RpcNotification)[keyof typeof RpcNotification];
