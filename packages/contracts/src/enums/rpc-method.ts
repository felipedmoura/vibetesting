/**
 * Every request method the engine accepts. The desktop shell (Rust) keeps a
 * mirrored allowlist; a test guarantees both lists stay identical.
 */
export const RpcMethod = {
  SystemPing: 'system.ping',
  SettingsGet: 'settings.get',
  SettingsUpdate: 'settings.update',
  ProjectsList: 'projects.list',
  ProjectsGet: 'projects.get',
  ProjectsCreate: 'projects.create',
  ProjectsUpdate: 'projects.update',
  ProjectsDelete: 'projects.delete',
  EnvironmentsList: 'environments.list',
  EnvironmentsCreate: 'environments.create',
  EnvironmentsUpdate: 'environments.update',
  EnvironmentsDelete: 'environments.delete',
  EnvironmentVariablesSet: 'environments.variables.set',
  EnvironmentVariablesDelete: 'environments.variables.delete',
  WorkflowsList: 'workflows.list',
  WorkflowsGet: 'workflows.get',
  WorkflowsCreate: 'workflows.create',
  WorkflowsUpdate: 'workflows.update',
  WorkflowsDelete: 'workflows.delete',
  WorkflowsStepShot: 'workflows.step_shot',
  FoldersList: 'folders.list',
  FoldersCreate: 'folders.create',
  FoldersUpdate: 'folders.update',
  FoldersDelete: 'folders.delete',
  ArchiveSet: 'archive.set',
  WorkflowsExport: 'workflows.export',
  WorkflowsDatasetGet: 'workflows.dataset.get',
  WorkflowsDatasetSet: 'workflows.dataset.set',
  RunsList: 'runs.list',
  RunsGet: 'runs.get',
  RunsStart: 'runs.start',
  RunsCancel: 'runs.cancel',
  RunsEvidence: 'runs.evidence',
  RunsRequests: 'runs.requests',
  PagesInspect: 'pages.inspect',
  PagesSnapshot: 'pages.snapshot',
  PagesList: 'pages.list',
  AiSettingsGet: 'ai.settings.get',
  AiSettingsUpdate: 'ai.settings.update',
  AiTest: 'ai.test',
  AiDraft: 'ai.draft',
  AiCancel: 'ai.cancel',
  RecorderStatus: 'recorder.status',
  RecorderStart: 'recorder.start',
  RecorderStop: 'recorder.stop',
  RecorderStepShot: 'recorder.step_shot',
  BrowserStatus: 'browser.status',
  BrowserInstall: 'browser.install',
  BrowserLaunch: 'browser.launch',
  BrowserClose: 'browser.close',
} as const;

export type RpcMethod = (typeof RpcMethod)[keyof typeof RpcMethod];

export const rpcMethods: readonly RpcMethod[] = Object.values(RpcMethod);

export function isRpcMethod(value: string): value is RpcMethod {
  return (rpcMethods as readonly string[]).includes(value);
}
