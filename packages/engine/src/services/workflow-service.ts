import {
  ErrorCode,
  type CreateWorkflowData,
  type UpdateWorkflowData,
} from '@vibetesting/contracts';
import type {
  Database,
  ProjectRepository,
  WorkflowRecord,
  WorkflowFolderRepository,
  WorkflowRepository,
  WorkflowVersion,
  WorkflowVersionRepository,
} from '@vibetesting/storage';
import {
  WORKFLOW_SCHEMA_VERSION,
  parseWorkflow,
  type Step,
  type Workflow,
} from '@vibetesting/workflow-schema';
import { newId, type Clock } from '../clock.ts';
import { EngineError } from '../errors.ts';
import type { EventBus } from '../events/event-bus.ts';
import type { EnvironmentService } from './environment-service.ts';

/** A workflow record together with the document of its latest version. */
export interface WorkflowDetails {
  record: WorkflowRecord;
  version: WorkflowVersion;
  /** `name` and `environmentId` always mirror the record, never an older snapshot. */
  workflow: Workflow;
}

const sameSteps = (left: Step[], right: Step[]): boolean =>
  JSON.stringify(left) === JSON.stringify(right);

export class WorkflowService {
  constructor(
    private readonly database: Database,
    private readonly projects: ProjectRepository,
    private readonly environments: EnvironmentService,
    private readonly workflows: WorkflowRepository,
    private readonly folders: WorkflowFolderRepository,
    private readonly versions: WorkflowVersionRepository,
    private readonly events: EventBus,
    private readonly clock: Clock,
  ) {}

  get(id: string): WorkflowDetails {
    const record = this.workflows.findById(id);
    if (!record) {
      throw EngineError.notFound(ErrorCode.WorkflowNotFound, 'Workflow', id);
    }
    return this.details(record);
  }

  listByProject(projectId: string): WorkflowDetails[] {
    if (!this.projects.findById(projectId)) {
      throw EngineError.notFound(ErrorCode.ProjectNotFound, 'Project', projectId);
    }
    return this.workflows.listByProject(projectId).map((record) => this.details(record));
  }

  create(data: CreateWorkflowData): WorkflowDetails {
    return this.database.transaction(() => {
      const environment = this.environments.get(data.environmentId);
      this.assertNameAvailable(environment.projectId, data.name);

      const now = this.clock.now();
      const record: WorkflowRecord = {
        id: newId(),
        projectId: environment.projectId,
        environmentId: environment.id,
        name: data.name,
        folderId: null,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      const document = this.validate(record, data.steps);
      this.workflows.insert(record);
      const version = this.versions.append(record.id, newId(), JSON.stringify(document), now);
      this.events.dispatch({
        type: 'WorkflowCreated',
        workflow: record,
        stepCount: data.steps.length,
      });
      return { record, version, workflow: document };
    });
  }

  /** Applies only the fields present in `data`, atomically. */
  update(id: string, data: UpdateWorkflowData): WorkflowDetails {
    return this.database.transaction(() => {
      let current = this.get(id);
      if (data.name !== undefined) current = this.setName(current, data.name);
      if (data.steps !== undefined) current = this.saveSteps(current, data.steps);
      if (data.folderId !== undefined) current = this.moveToFolder(current, data.folderId);
      return current;
    });
  }

  /** Moves the recording into a folder of its project (null = the root). */
  moveToFolder(details: WorkflowDetails, folderId: string | null): WorkflowDetails {
    if (details.record.folderId === folderId) return details;
    if (folderId !== null) {
      const folder = this.folders.findById(folderId);
      if (!folder) throw EngineError.notFound(ErrorCode.FolderNotFound, 'Folder', folderId);
      if (folder.projectId !== details.record.projectId) {
        throw new EngineError(ErrorCode.FolderOtherProject, 'The folder is in another project');
      }
    }
    return this.database.transaction(() => {
      this.workflows.setFolder(details.record.id, folderId);
      const record = { ...details.record, folderId };
      this.events.dispatch({
        type: 'WorkflowMoved',
        workflow: record,
        from: details.record.folderId,
        to: folderId,
      });
      return { ...details, record };
    });
  }

  setName(details: WorkflowDetails, name: string): WorkflowDetails {
    if (details.record.name === name) return details;
    return this.database.transaction(() => {
      this.assertNameAvailable(details.record.projectId, name);
      const updatedAt = this.clock.now();
      this.workflows.updateName(details.record.id, name, updatedAt);
      const record = { ...details.record, name, updatedAt };
      this.events.dispatch({
        type: 'WorkflowNameUpdated',
        workflow: record,
        oldValue: details.record.name,
        newValue: name,
      });
      return { ...details, record, workflow: { ...details.workflow, name } };
    });
  }

  /** Saves a new immutable version, unless the steps are identical to the latest one. */
  saveSteps(details: WorkflowDetails, steps: Step[]): WorkflowDetails {
    const document = this.validate(details.record, steps);
    if (sameSteps(details.workflow.steps, document.steps)) return details;
    return this.database.transaction(() => {
      const now = this.clock.now();
      const version = this.versions.append(
        details.record.id,
        newId(),
        JSON.stringify(document),
        now,
      );
      this.workflows.touch(details.record.id, now);
      const record = { ...details.record, updatedAt: now };
      this.events.dispatch({
        type: 'WorkflowVersionSaved',
        workflow: record,
        version: version.version,
        stepCount: document.steps.length,
      });
      return { record, version, workflow: document };
    });
  }

  delete(details: WorkflowDetails): WorkflowRecord {
    return this.database.transaction(() => {
      this.workflows.delete(details.record.id);
      this.events.dispatch({ type: 'WorkflowDeleted', workflow: details.record });
      return details.record;
    });
  }

  private details(record: WorkflowRecord): WorkflowDetails {
    const version = this.versions.findLatest(record.id);
    if (!version) {
      throw new EngineError(ErrorCode.WorkflowInvalid, `Workflow ${record.id} has no version`);
    }
    let raw: unknown;
    try {
      raw = JSON.parse(version.dslJson);
    } catch {
      throw new EngineError(ErrorCode.WorkflowInvalid, `Workflow ${record.id} holds invalid JSON`);
    }
    const parsed = parseWorkflow(raw);
    if (!parsed.success) {
      throw new EngineError(ErrorCode.WorkflowInvalid, `Workflow ${record.id} fails its schema`);
    }
    return {
      record,
      version,
      workflow: { ...parsed.workflow, name: record.name, environmentId: record.environmentId },
    };
  }

  /** Builds the document and validates it, so what is stored always parses. */
  private validate(record: WorkflowRecord, steps: Step[]): Workflow {
    const parsed = parseWorkflow({
      schemaVersion: WORKFLOW_SCHEMA_VERSION,
      id: record.id,
      name: record.name,
      environmentId: record.environmentId,
      steps,
    });
    if (!parsed.success) {
      throw EngineError.validation(parsed.issues);
    }
    return parsed.workflow;
  }

  private assertNameAvailable(projectId: string, name: string): void {
    if (this.workflows.findByProjectAndName(projectId, name)) {
      throw new EngineError(ErrorCode.WorkflowNameTaken, `Workflow name "${name}" in use`);
    }
  }
}
