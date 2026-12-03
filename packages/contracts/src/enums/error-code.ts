/**
 * Error codes returned by the engine. Each value is also the translation key
 * the UI uses to show a localized message.
 */
export const ErrorCode = {
  Validation: 'errors.validation',
  UnknownMethod: 'errors.unknown_method',
  InvalidRequest: 'errors.invalid_request',
  Internal: 'errors.internal',
  EngineUnavailable: 'errors.engine_unavailable',
  ProjectNotFound: 'errors.project.not_found',
  EnvironmentNotFound: 'errors.environment.not_found',
  EnvironmentNameTaken: 'errors.environment.name_taken',
  VariableNotFound: 'errors.variable.not_found',
  WorkflowNotFound: 'errors.workflow.not_found',
  WorkflowNameTaken: 'errors.workflow.name_taken',
  WorkflowInvalid: 'errors.workflow.invalid',
  RunNotFound: 'errors.run.not_found',
  RunBusy: 'errors.run.busy',
  DatasetEmpty: 'errors.dataset.empty',
  RunNotRunning: 'errors.run.not_running',
  RunEvidenceNotFound: 'errors.run.evidence_not_found',
  StepShotNotFound: 'errors.step_shot.not_found',
  RecorderBusy: 'errors.recorder.busy',
  RecorderNotRecording: 'errors.recorder.not_recording',
  PageInspectFailed: 'errors.page.inspect_failed',
  AiNotConfigured: 'errors.ai.not_configured',
  AiBusy: 'errors.ai.busy',
  AiConsentRequired: 'errors.ai.consent_required',
  AiUnauthorized: 'errors.ai.unauthorized',
  AiRateLimited: 'errors.ai.rate_limited',
  AiUnreachable: 'errors.ai.unreachable',
  AiBadReply: 'errors.ai.bad_reply',
  AiInvalidDraft: 'errors.ai.invalid_draft',
  AiCancelled: 'errors.ai.cancelled',
  BrowserNotInstalled: 'errors.browser.not_installed',
  BrowserBusy: 'errors.browser.busy',
  BrowserNotRunning: 'errors.browser.not_running',
  BrowserInstallFailed: 'errors.browser.install_failed',
  BrowserLaunchFailed: 'errors.browser.launch_failed',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];
