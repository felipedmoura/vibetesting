import type { BrowserSessionResource, Locale } from '@vibetesting/contracts';
import type {
  Environment,
  WorkflowFolder,
  EnvironmentVariable,
  Project,
  WorkflowRecord,
  WorkflowRun,
} from '@vibetesting/storage';

/**
 * Domain events, dispatched synchronously inside the transaction that caused
 * them so audit records are committed atomically with the change.
 */
export type DomainEvent =
  | { type: 'ProjectCreated'; project: Project }
  | { type: 'ProjectNameUpdated'; project: Project; oldValue: string; newValue: string }
  | {
      type: 'ProjectDescriptionUpdated';
      project: Project;
      oldValue: string | null;
      newValue: string | null;
    }
  | { type: 'ProjectDeleted'; project: Project }
  | { type: 'EnvironmentCreated'; environment: Environment }
  | { type: 'EnvironmentNameUpdated'; environment: Environment; oldValue: string; newValue: string }
  | {
      type: 'EnvironmentKindUpdated';
      environment: Environment;
      oldValue: Environment['kind'];
      newValue: Environment['kind'];
    }
  | {
      type: 'EnvironmentBaseUrlUpdated';
      environment: Environment;
      oldValue: string;
      newValue: string;
    }
  | {
      type: 'EnvironmentAllowedDomainsUpdated';
      environment: Environment;
      oldValue: string[];
      newValue: string[];
    }
  | {
      type: 'EnvironmentNavigationRestrictionUpdated';
      environment: Environment;
      oldValue: boolean;
      newValue: boolean;
    }
  | { type: 'EnvironmentDeleted'; environment: Environment }
  | { type: 'EnvironmentVariableCreated'; variable: EnvironmentVariable }
  | {
      type: 'EnvironmentVariableValueUpdated';
      variable: EnvironmentVariable;
      previous: EnvironmentVariable;
    }
  | { type: 'EnvironmentVariableDeleted'; variable: EnvironmentVariable }
  | { type: 'WorkflowCreated'; workflow: WorkflowRecord; stepCount: number }
  | { type: 'WorkflowNameUpdated'; workflow: WorkflowRecord; oldValue: string; newValue: string }
  | { type: 'WorkflowVersionSaved'; workflow: WorkflowRecord; version: number; stepCount: number }
  | { type: 'WorkflowDeleted'; workflow: WorkflowRecord }
  | {
      type: 'WorkflowDatasetUpdated';
      workflow: WorkflowRecord;
      columns: string[];
      rowCount: number;
    }
  | {
      type: 'EntityArchiveChanged';
      kind: 'project' | 'environment' | 'workflow';
      id: string;
      name: string;
      archived: boolean;
      projectId: string;
    }
  | {
      type: 'FolderChanged';
      change: 'created' | 'renamed' | 'moved' | 'deleted';
      folder: WorkflowFolder;
      oldValue?: string | null;
      newValue?: string | null;
    }
  | { type: 'WorkflowMoved'; workflow: WorkflowRecord; from: string | null; to: string | null }
  | { type: 'RunStarted'; run: WorkflowRun; workflow: WorkflowRecord }
  | { type: 'RunFinished'; run: WorkflowRun }
  | { type: 'RecordingStarted'; environmentId: string }
  | { type: 'RecordingStopped'; environmentId: string; stepCount: number }
  | { type: 'SettingsLocaleUpdated'; oldValue: Locale; newValue: Locale }
  | { type: 'AiSettingsUpdated'; activeProvider: string | null; sharing: string }
  | {
      type: 'AiDraftRequested';
      provider: string;
      model: string;
      outcome: string;
      inputTokens: number;
      outputTokens: number;
      environmentId: string;
    }
  | { type: 'BrowserInstalled'; browserVersion: string }
  | { type: 'BrowserLaunched'; session: BrowserSessionResource }
  | { type: 'BrowserClosed'; session: BrowserSessionResource };

export type DomainEventType = DomainEvent['type'];

export type DomainEventOf<T extends DomainEventType> = Extract<DomainEvent, { type: T }>;
