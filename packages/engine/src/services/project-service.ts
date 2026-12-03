import { ErrorCode, type CreateProjectData, type UpdateProjectData } from '@vibetesting/contracts';
import type {
  Database,
  EnvironmentVariableRepository,
  Project,
  ProjectRepository,
  ProjectWithEnvironmentCount,
} from '@vibetesting/storage';
import { newId, type Clock } from '../clock.ts';
import { EngineError } from '../errors.ts';
import type { EventBus } from '../events/event-bus.ts';
import type { EnvironmentService, WithReleasedSecrets } from './environment-service.ts';

export class ProjectService {
  constructor(
    private readonly database: Database,
    private readonly projects: ProjectRepository,
    private readonly variables: EnvironmentVariableRepository,
    private readonly environmentService: EnvironmentService,
    private readonly events: EventBus,
    private readonly clock: Clock,
  ) {}

  list(): ProjectWithEnvironmentCount[] {
    return this.projects.listWithEnvironmentCount();
  }

  get(id: string): Project {
    const project = this.projects.findById(id);
    if (!project) {
      throw EngineError.notFound(ErrorCode.ProjectNotFound, 'Project', id);
    }
    return project;
  }

  getWithEnvironmentCount(id: string): ProjectWithEnvironmentCount {
    return { project: this.get(id), environmentCount: this.projects.countEnvironments(id) };
  }

  /** Creates the project and, when given, its first environment in one transaction. */
  create(data: CreateProjectData): Project {
    return this.database.transaction(() => {
      const now = this.clock.now();
      const project: Project = {
        id: newId(),
        name: data.name,
        description: data.description,
        createdAt: now,
        archivedAt: null,
        updatedAt: now,
      };
      this.projects.insert(project);
      this.events.dispatch({ type: 'ProjectCreated', project });

      if (data.initialEnvironment) {
        this.environmentService.create({ ...data.initialEnvironment, projectId: project.id });
      }
      return project;
    });
  }

  /** Applies only the fields present in `data`; `description: null` clears it. */
  update(project: Project, data: UpdateProjectData): Project {
    return this.database.transaction(() => {
      let current = project;
      if (data.name !== undefined) current = this.setName(current, data.name);
      if (data.description !== undefined) current = this.setDescription(current, data.description);
      return current;
    });
  }

  setName(project: Project, name: string): Project {
    if (project.name === name) return project;
    return this.database.transaction(() => {
      const updated = this.persist(project, { name });
      this.events.dispatch({
        type: 'ProjectNameUpdated',
        project: updated,
        oldValue: project.name,
        newValue: name,
      });
      return updated;
    });
  }

  setDescription(project: Project, description: string | null): Project {
    const normalized = description === '' ? null : description;
    if (project.description === normalized) return project;
    return this.database.transaction(() => {
      const updated = this.persist(project, { description: normalized });
      this.events.dispatch({
        type: 'ProjectDescriptionUpdated',
        project: updated,
        oldValue: project.description,
        newValue: normalized,
      });
      return updated;
    });
  }

  /** Deletes the project with its environments; returns the secrets to purge. */
  delete(project: Project): WithReleasedSecrets<Project> {
    return this.database.transaction(() => {
      const releasedSecretRefs = this.variables.listSecretRefsByProject(project.id);
      this.projects.delete(project.id);
      this.events.dispatch({ type: 'ProjectDeleted', project });
      return { value: project, releasedSecretRefs };
    });
  }

  private persist(
    project: Project,
    columns: Partial<Pick<Project, 'name' | 'description'>>,
  ): Project {
    const updatedAt = this.clock.now();
    this.projects.update(project.id, columns, updatedAt);
    return { ...project, ...columns, updatedAt };
  }
}
