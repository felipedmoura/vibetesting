/** Lifecycle of the recorder. `finished` = the window closed, the draft awaits collection. */
export const RecorderStatus = {
  Idle: 'idle',
  Recording: 'recording',
  Finished: 'finished',
} as const;

export type RecorderStatus = (typeof RecorderStatus)[keyof typeof RecorderStatus];

/** Non-fatal issues found while recording; the UI shows them next to the draft. */
export const RecorderWarning = {
  PasswordVariable: 'password_variable',
  FrameNotSupported: 'frame_not_supported',
  PageNotSupported: 'page_not_supported',
  LocatorNotFound: 'locator_not_found',
  StepLimitReached: 'step_limit_reached',
} as const;

export type RecorderWarning = (typeof RecorderWarning)[keyof typeof RecorderWarning];

export function recorderWarningLabel(warning: RecorderWarning): string {
  return `recorder.warning.${warning}`;
}
