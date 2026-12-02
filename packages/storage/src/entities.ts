import type { EnvironmentKind, LogAction } from '@vibetesting/contracts';

/** Persisted project. Timestamps are ISO 8601 UTC. */
export interface Project {
  id: string;
  name: string;
  /** Free text, null when not provided. */
  description: string | null;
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
