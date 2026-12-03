import type { EnvironmentKind, LogAction, RunStatus, RunStepStatus } from '@vibetesting/contracts';

/** Persisted project. Timestamps are ISO 8601 UTC. */
export interface Project {
  id: string;
  name: string;
  /** Free text, null when not provided. */
  description: string | null;
  /** Set while archived: hidden by default and not runnable. */
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Target environment of a project (e.g. staging). */
export interface Environment {
  id: string;
  projectId: string;
  name: string;
  kind: EnvironmentKind;
  baseUrl: string;
  /** Extra hostnames (optionally `*.`-prefixed) navigation may reach. */
  allowedDomains: string[];
  /** When false the session may open any address; the allowed domains are then ignored. */
  restrictNavigation: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Plain variable (value set, secretRef null) or secret (value null, secretRef set). */
export interface EnvironmentVariable {
  id: string;
  environmentId: string;
  name: string;
  value: string | null;
  isSecret: boolean;
  secretRef: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Saved flow. Its content lives in immutable {@link WorkflowVersion} rows. */
export interface WorkflowRecord {
  id: string;
  projectId: string;
  environmentId: string;
  name: string;
  /** Folder the recording sits in; null = the root of the project. */
  folderId: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** A folder of recordings, nested through `parentId` (null = the root). */
export interface WorkflowFolder {
  id: string;
  projectId: string;
  parentId: string | null;
  name: string;
  createdAt: string;
  updatedAt: string;
}

/** One immutable snapshot of a workflow DSL document (raw JSON, validated by the engine). */
export interface WorkflowVersion {
  id: string;
  workflowId: string;
  version: number;
  dslJson: string;
  createdAt: string;
}

/** Execution of one workflow version. */
export interface WorkflowRun {
  id: string;
  workflowId: string;
  version: number;
  status: RunStatus;
  startedAt: string;
  finishedAt: string | null;
  /** Shared by the runs started for the rows of one dataset; null for an ordinary run. */
  batchId: string | null;
  /** 1-based row of the dataset this run used; null for an ordinary run. */
  datasetRow: number | null;
}

/** Values a workflow is run with, one run per row. */
export interface WorkflowDataset {
  workflowId: string;
  columns: string[];
  rows: string[][];
  updatedAt: string;
}

/** A network request made during a run. */
export interface RunRequest {
  runId: string;
  position: number;
  method: string;
  url: string;
  resourceType: string;
  status: number | null;
  durationMs: number | null;
  failed: boolean;
}

/** Result of one step in a run. `screenshotPath` is relative to the app data directory. */
export interface WorkflowRunStep {
  runId: string;
  stepId: string;
  position: number;
  status: RunStepStatus;
  errorKey: string | null;
  /** JSON `{ expected, actual }` of a failed assertion. */
  detail: string | null;
  screenshotPath: string | null;
  /** The preferred locator no longer matched and a fallback was used. */
  usedFallback: boolean;
}

/** Immutable audit record. Values are JSON-serializable and secret-free. */
export interface AuditEntry {
  id: string;
  action: LogAction;
  entityType: string;
  entityId: string;
  oldValue: unknown;
  newValue: unknown;
  context: Record<string, unknown> | null;
  createdAt: string;
}

/** Last reading of a page, kept so it can be shown without opening a browser. */
export interface PageSnapshot {
  environmentId: string;
  /** Normalized address (absolute, without fragment). */
  url: string;
  /** The page inspection (fields and screenshot) serialized as JSON. */
  data: string;
  capturedAt: string;
}
