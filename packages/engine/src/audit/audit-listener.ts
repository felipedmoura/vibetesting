import { LogAction } from '@vibetesting/contracts';
import type { AuditLogRepository, EnvironmentVariable } from '@vibetesting/storage';
import { newId, type Clock } from '../clock.ts';
import type { DomainEventOf, DomainEventType } from '../events/domain-events.ts';
import type { EventBus } from '../events/event-bus.ts';

const EntityType = {
  Project: 'project',
  Environment: 'environment',
  EnvironmentVariable: 'environment_variable',
  Workflow: 'workflow',
  Folder: 'folder',
  Settings: 'settings',
  Ai: 'ai',
  Browser: 'browser',
  Recorder: 'recorder',
  Run: 'run',
} as const;

type EntityType = (typeof EntityType)[keyof typeof EntityType];

interface AuditRecord {
  action: LogAction;
  entityType: EntityType;
  entityId: string;
  oldValue?: unknown;
  newValue?: unknown;
  context?: Record<string, unknown>;
}

/** Variable values are never audited, only whether the variable is secret. */
function variableSnapshot(variable: EnvironmentVariable): Record<string, unknown> {
  return { name: variable.name, isSecret: variable.isSecret };
}

/** Maps each domain event to exactly one audit record. */
const auditMappers: { [T in DomainEventType]: (event: DomainEventOf<T>) => AuditRecord } = {
  ProjectCreated: ({ project }) => ({
    action: LogAction.ProjectCreated,
    entityType: EntityType.Project,
    entityId: project.id,
    newValue: { name: project.name, description: project.description },
  }),
  ProjectNameUpdated: ({ project, oldValue, newValue }) => ({
    action: LogAction.ProjectNameUpdated,
    entityType: EntityType.Project,
    entityId: project.id,
    oldValue,
    newValue,
  }),
  ProjectDescriptionUpdated: ({ project, oldValue, newValue }) => ({
    action: LogAction.ProjectDescriptionUpdated,
    entityType: EntityType.Project,
    entityId: project.id,
    oldValue,
    newValue,
  }),
  ProjectDeleted: ({ project }) => ({
    action: LogAction.ProjectDeleted,
    entityType: EntityType.Project,
    entityId: project.id,
    oldValue: { name: project.name },
  }),
  EnvironmentCreated: ({ environment }) => ({
    action: LogAction.EnvironmentCreated,
    entityType: EntityType.Environment,
    entityId: environment.id,
    newValue: {
      name: environment.name,
      kind: environment.kind,
      baseUrl: environment.baseUrl,
      allowedDomains: environment.allowedDomains,
      restrictNavigation: environment.restrictNavigation,
    },
    context: { projectId: environment.projectId },
  }),
  EnvironmentNameUpdated: ({ environment, oldValue, newValue }) => ({
    action: LogAction.EnvironmentNameUpdated,
    entityType: EntityType.Environment,
    entityId: environment.id,
    oldValue,
    newValue,
  }),
  EnvironmentKindUpdated: ({ environment, oldValue, newValue }) => ({
    action: LogAction.EnvironmentKindUpdated,
    entityType: EntityType.Environment,
    entityId: environment.id,
    oldValue,
    newValue,
  }),
  EnvironmentBaseUrlUpdated: ({ environment, oldValue, newValue }) => ({
    action: LogAction.EnvironmentBaseUrlUpdated,
    entityType: EntityType.Environment,
    entityId: environment.id,
    oldValue,
    newValue,
  }),
  EnvironmentAllowedDomainsUpdated: ({ environment, oldValue, newValue }) => ({
    action: LogAction.EnvironmentAllowedDomainsUpdated,
    entityType: EntityType.Environment,
    entityId: environment.id,
    oldValue,
    newValue,
  }),
  EnvironmentNavigationRestrictionUpdated: ({ environment, oldValue, newValue }) => ({
    action: LogAction.EnvironmentNavigationRestrictionUpdated,
    entityType: EntityType.Environment,
    entityId: environment.id,
    oldValue,
    newValue,
  }),
  EnvironmentDeleted: ({ environment }) => ({
    action: LogAction.EnvironmentDeleted,
    entityType: EntityType.Environment,
    entityId: environment.id,
    oldValue: { name: environment.name },
    context: { projectId: environment.projectId },
  }),
  EnvironmentVariableCreated: ({ variable }) => ({
    action: LogAction.EnvironmentVariableCreated,
    entityType: EntityType.EnvironmentVariable,
    entityId: variable.id,
    newValue: variableSnapshot(variable),
    context: { environmentId: variable.environmentId },
  }),
  EnvironmentVariableValueUpdated: ({ variable, previous }) => ({
    action: LogAction.EnvironmentVariableValueUpdated,
    entityType: EntityType.EnvironmentVariable,
    entityId: variable.id,
    oldValue: variableSnapshot(previous),
    newValue: variableSnapshot(variable),
    context: { environmentId: variable.environmentId },
  }),
  EnvironmentVariableDeleted: ({ variable }) => ({
    action: LogAction.EnvironmentVariableDeleted,
    entityType: EntityType.EnvironmentVariable,
    entityId: variable.id,
    oldValue: variableSnapshot(variable),
    context: { environmentId: variable.environmentId },
  }),
  WorkflowCreated: ({ workflow, stepCount }) => ({
    action: LogAction.WorkflowCreated,
    entityType: EntityType.Workflow,
    entityId: workflow.id,
    newValue: { name: workflow.name, stepCount },
    context: { projectId: workflow.projectId, environmentId: workflow.environmentId },
  }),
  WorkflowNameUpdated: ({ workflow, oldValue, newValue }) => ({
    action: LogAction.WorkflowNameUpdated,
    entityType: EntityType.Workflow,
    entityId: workflow.id,
    oldValue,
    newValue,
  }),
  WorkflowVersionSaved: ({ workflow, version, stepCount }) => ({
    action: LogAction.WorkflowVersionSaved,
    entityType: EntityType.Workflow,
    entityId: workflow.id,
    newValue: { version, stepCount },
  }),
  // Only the shape is audited: the cells are data the user may not want copied around.
  WorkflowDatasetUpdated: ({ workflow, columns, rowCount }) => ({
    action: LogAction.WorkflowDatasetUpdated,
    entityType: EntityType.Workflow,
    entityId: workflow.id,
    newValue: { columns, rowCount },
    context: { projectId: workflow.projectId },
  }),
  WorkflowDeleted: ({ workflow }) => ({
    action: LogAction.WorkflowDeleted,
    entityType: EntityType.Workflow,
    entityId: workflow.id,
    oldValue: { name: workflow.name },
    context: { projectId: workflow.projectId, environmentId: workflow.environmentId },
  }),
  EntityArchiveChanged: ({ kind, id, name, archived, projectId }) => ({
    action: archived ? LogAction.EntityArchived : LogAction.EntityRestored,
    entityType:
      EntityType[
        kind === 'project' ? 'Project' : kind === 'environment' ? 'Environment' : 'Workflow'
      ],
    entityId: id,
    newValue: { name },
    context: { projectId },
  }),
  FolderChanged: ({ change, folder, oldValue, newValue }) => ({
    action:
      change === 'created'
        ? LogAction.FolderCreated
        : change === 'deleted'
          ? LogAction.FolderDeleted
          : LogAction.FolderUpdated,
    entityType: EntityType.Folder,
    entityId: folder.id,
    ...(change === 'created' ? { newValue: { name: folder.name, parentId: folder.parentId } } : {}),
    ...(change === 'deleted' ? { oldValue: { name: folder.name } } : {}),
    ...(change === 'renamed' || change === 'moved'
      ? {
          oldValue: { [change === 'renamed' ? 'name' : 'parentId']: oldValue ?? null },
          newValue: { [change === 'renamed' ? 'name' : 'parentId']: newValue ?? null },
        }
      : {}),
    context: { projectId: folder.projectId },
  }),
  WorkflowMoved: ({ workflow, from, to }) => ({
    action: LogAction.WorkflowMoved,
    entityType: EntityType.Workflow,
    entityId: workflow.id,
    oldValue: { folderId: from },
    newValue: { folderId: to },
    context: { projectId: workflow.projectId },
  }),
  RunStarted: ({ run, workflow }) => ({
    action: LogAction.RunStarted,
    entityType: EntityType.Run,
    entityId: run.id,
    newValue: { version: run.version },
    context: { workflowId: workflow.id, environmentId: workflow.environmentId },
  }),
  RunFinished: ({ run }) => ({
    action: LogAction.RunFinished,
    entityType: EntityType.Run,
    entityId: run.id,
    newValue: { status: run.status },
    context: { workflowId: run.workflowId },
  }),
  RecordingStarted: ({ environmentId }) => ({
    action: LogAction.RecordingStarted,
    entityType: EntityType.Recorder,
    entityId: environmentId,
  }),
  RecordingStopped: ({ environmentId, stepCount }) => ({
    action: LogAction.RecordingStopped,
    entityType: EntityType.Recorder,
    entityId: environmentId,
    newValue: { stepCount },
  }),
  SettingsLocaleUpdated: ({ oldValue, newValue }) => ({
    action: LogAction.SettingsLocaleUpdated,
    entityType: EntityType.Settings,
    entityId: 'locale',
    oldValue,
    newValue,
  }),
  AiSettingsUpdated: ({ activeProvider, sharing }) => ({
    action: LogAction.AiSettingsUpdated,
    entityType: EntityType.Ai,
    entityId: 'settings',
    newValue: { activeProvider, sharing },
  }),
  // Prompts and replies are never audited, only who answered and what it cost.
  AiDraftRequested: ({ environmentId, ...usage }) => ({
    action: LogAction.AiDraftRequested,
    entityType: EntityType.Ai,
    entityId: 'draft',
    newValue: usage,
    context: { environmentId },
  }),
  BrowserInstalled: ({ browserVersion }) => ({
    action: LogAction.BrowserInstalled,
    entityType: EntityType.Browser,
    entityId: 'chromium',
    newValue: { browserVersion },
  }),
  BrowserLaunched: ({ session }) => ({
    action: LogAction.BrowserLaunched,
    entityType: EntityType.Browser,
    entityId: 'chromium',
    context: { ...session },
  }),
  BrowserClosed: ({ session }) => ({
    action: LogAction.BrowserClosed,
    entityType: EntityType.Browser,
    entityId: 'chromium',
    context: { ...session },
  }),
};

/** Persists one audit entry per domain event through the central LogAction enum. */
export function registerAuditListener(
  bus: EventBus,
  repository: AuditLogRepository,
  clock: Clock,
): void {
  for (const type of Object.keys(auditMappers) as DomainEventType[]) {
    bus.on(type, (event) => {
      const record = (auditMappers[type] as (event: DomainEventOf<DomainEventType>) => AuditRecord)(
        event,
      );
      repository.insert({
        id: newId(),
        action: record.action,
        entityType: record.entityType,
        entityId: record.entityId,
        oldValue: record.oldValue ?? null,
        newValue: record.newValue ?? null,
        context: record.context ?? null,
        createdAt: clock.now(),
      });
    });
  }
}
