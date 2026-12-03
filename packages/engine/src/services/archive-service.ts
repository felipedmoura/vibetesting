import { ErrorCode, type ArchiveResource, type SetArchivedData } from '@vibetesting/contracts';
import type {
  Database,
  Environment,
  WorkflowRecord,
  EnvironmentRepository,
  ProjectRepository,
  WorkflowRepository,
} from '@vibetesting/storage';
import type { Clock } from '../clock.ts';
import { EngineError } from '../errors.ts';
import type { EventBus } from '../events/event-bus.ts';

/**
 * Archiving hides a project, environment or recording and stops it from running; nothing is
 * deleted, so it can be restored. Archiving an environment also stops its recordings (a run
 * checks the whole chain, see `archivedReason`).
 */
export class ArchiveService {
  constructor(
    private readonly database: Database,
    private readonly projects: ProjectRepository,
    private readonly environments: EnvironmentRepository,
    private readonly workflows: WorkflowRepository,
    private readonly events: EventBus,
    private readonly clock: Clock,
  ) {}

  /** A recording cannot run when it, its environment or its project is archived. */
  assertRunnable(workflow: WorkflowRecord): void {
    if (
      workflow.archivedAt !== null ||
      this.environments.findById(workflow.environmentId)?.archivedAt ||
      this.projects.findById(workflow.projectId)?.archivedAt
    ) {
      throw new EngineError(ErrorCode.RunArchived, 'This recording or its environment is archived');
    }
  }

  /** Nothing is recorded into an archived environment or project. */
  assertRecordable(environment: Environment): void {
    if (
      environment.archivedAt !== null ||
      this.projects.findById(environment.projectId)?.archivedAt
    ) {
      throw new EngineError(ErrorCode.EnvironmentArchived, 'This environment is archived');
    }
  }

  set({ kind, id, archived }: SetArchivedData): ArchiveResource {
    return this.database.transaction(() => {
      const archivedAt = archived ? this.clock.now() : null;
      let name: string;
      let projectId: string;
      let current: string | null;
      if (kind === 'project') {
        const project = this.projects.findById(id);
        if (!project) throw EngineError.notFound(ErrorCode.ProjectNotFound, 'Project', id);
        ({ name, id: projectId } = project);
        current = project.archivedAt;
      } else if (kind === 'environment') {
        const environment = this.environments.findById(id);
        if (!environment) {
          throw EngineError.notFound(ErrorCode.EnvironmentNotFound, 'Environment', id);
        }
        ({ name, projectId } = environment);
        current = environment.archivedAt;
      } else {
        const workflow = this.workflows.findById(id);
        if (!workflow) throw EngineError.notFound(ErrorCode.WorkflowNotFound, 'Workflow', id);
        ({ name, projectId } = workflow);
        current = workflow.archivedAt;
      }
      // Already in the wanted state: keep the original date and do not audit again.
      if ((current !== null) === archived) return { kind, id, archivedAt: current };

      if (kind === 'project') this.projects.setArchived(id, archivedAt);
      else if (kind === 'environment') this.environments.setArchived(id, archivedAt);
      else this.workflows.setArchived(id, archivedAt);
      this.events.dispatch({ type: 'EntityArchiveChanged', kind, id, name, archived, projectId });
      return { kind, id, archivedAt };
    });
  }
}
