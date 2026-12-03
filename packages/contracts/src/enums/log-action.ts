/**
 * Single centralized catalogue of audited actions (`domain.operation`).
 * Values are stored in the audit log and must never change once released.
 */
export const LogAction = {
  ProjectCreated: 'project.created',
  ProjectNameUpdated: 'project.name_updated',
  ProjectDescriptionUpdated: 'project.description_updated',
  ProjectDeleted: 'project.deleted',
  EnvironmentCreated: 'environment.created',
  EnvironmentNameUpdated: 'environment.name_updated',
  EnvironmentKindUpdated: 'environment.kind_updated',
  EnvironmentBaseUrlUpdated: 'environment.base_url_updated',
  EnvironmentAllowedDomainsUpdated: 'environment.allowed_domains_updated',
  EnvironmentNavigationRestrictionUpdated: 'environment.navigation_restriction_updated',
  EnvironmentDeleted: 'environment.deleted',
  EnvironmentVariableCreated: 'environment_variable.created',
  EnvironmentVariableValueUpdated: 'environment_variable.value_updated',
  EnvironmentVariableDeleted: 'environment_variable.deleted',
  WorkflowCreated: 'workflow.created',
  WorkflowNameUpdated: 'workflow.name_updated',
  WorkflowVersionSaved: 'workflow.version_saved',
  FolderCreated: 'folder.created',
  FolderUpdated: 'folder.updated',
  FolderDeleted: 'folder.deleted',
  WorkflowMoved: 'workflow.moved',
  EntityArchived: 'entity.archived',
  EntityRestored: 'entity.restored',
  WorkflowDatasetUpdated: 'workflow.dataset_updated',
  WorkflowDeleted: 'workflow.deleted',
  RunStarted: 'run.started',
  RunFinished: 'run.finished',
  RecordingStarted: 'recording.started',
  RecordingStopped: 'recording.stopped',
  SettingsLocaleUpdated: 'settings.locale_updated',
  AiSettingsUpdated: 'ai.settings_updated',
  AiDraftRequested: 'ai.draft_requested',
  BrowserInstalled: 'browser.installed',
  BrowserLaunched: 'browser.launched',
  BrowserClosed: 'browser.closed',
} as const;

export type LogAction = (typeof LogAction)[keyof typeof LogAction];
