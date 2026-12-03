import {
  ErrorCode,
  buildSecretRef,
  type CreateEnvironmentData,
  type EnvironmentKind,
  type SetEnvironmentVariableData,
  type UpdateEnvironmentData,
} from '@vibetesting/contracts';
import type {
  Database,
  Environment,
  EnvironmentColumns,
  EnvironmentRepository,
  EnvironmentVariable,
  EnvironmentVariableRepository,
  ProjectRepository,
} from '@vibetesting/storage';
import { newId, type Clock } from '../clock.ts';
import { EngineError } from '../errors.ts';
import type { EventBus } from '../events/event-bus.ts';

export interface EnvironmentWithVariables {
  environment: Environment;
  variables: EnvironmentVariable[];
}

/** Result of an operation that may leave keychain secrets unreferenced. */
export interface WithReleasedSecrets<T> {
  value: T;
  releasedSecretRefs: string[];
}

function normalizeDomains(domains: string[]): string[] {
  return [...new Set(domains)];
}

function sameList(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((item, index) => item === right[index]);
}

export class EnvironmentService {
  constructor(
    private readonly database: Database,
    private readonly projects: ProjectRepository,
    private readonly environments: EnvironmentRepository,
    private readonly variables: EnvironmentVariableRepository,
    private readonly events: EventBus,
    private readonly clock: Clock,
  ) {}

  get(id: string): Environment {
    const environment = this.environments.findById(id);
    if (!environment) {
      throw EngineError.notFound(ErrorCode.EnvironmentNotFound, 'Environment', id);
    }
    return environment;
  }

  getWithVariables(id: string): EnvironmentWithVariables {
    const environment = this.get(id);
    return { environment, variables: this.variables.listByEnvironments([id]).get(id) ?? [] };
  }

  listByProject(projectId: string): EnvironmentWithVariables[] {
    if (!this.projects.findById(projectId)) {
      throw EngineError.notFound(ErrorCode.ProjectNotFound, 'Project', projectId);
    }
    const environments = this.environments.listByProject(projectId);
    const variables = this.variables.listByEnvironments(environments.map(({ id }) => id));
    return environments.map((environment) => ({
      environment,
      variables: variables.get(environment.id) ?? [],
    }));
  }

  create(data: CreateEnvironmentData): Environment {
    return this.database.transaction(() => {
      if (!this.projects.findById(data.projectId)) {
        throw EngineError.notFound(ErrorCode.ProjectNotFound, 'Project', data.projectId);
      }
      this.assertNameAvailable(data.projectId, data.name);

      const now = this.clock.now();
      const environment: Environment = {
        id: newId(),
        projectId: data.projectId,
        name: data.name,
        kind: data.kind,
        baseUrl: data.baseUrl,
        allowedDomains: normalizeDomains(data.allowedDomains),
        archivedAt: null,
        restrictNavigation: data.restrictNavigation,
        createdAt: now,
        updatedAt: now,
      };
      this.environments.insert(environment);
      this.events.dispatch({ type: 'EnvironmentCreated', environment });
      return environment;
    });
  }

  /** Applies only the fields present in `data`, atomically. */
  update(environment: Environment, data: UpdateEnvironmentData): Environment {
    return this.database.transaction(() => {
      let current = environment;
      if (data.name !== undefined) current = this.setName(current, data.name);
      if (data.kind !== undefined) current = this.setKind(current, data.kind);
      if (data.baseUrl !== undefined) current = this.setBaseUrl(current, data.baseUrl);
      if (data.allowedDomains !== undefined) {
        current = this.setAllowedDomains(current, data.allowedDomains);
      }
      if (data.restrictNavigation !== undefined) {
        current = this.setRestrictNavigation(current, data.restrictNavigation);
      }
      return current;
    });
  }

  setName(environment: Environment, name: string): Environment {
    if (environment.name === name) return environment;
    return this.database.transaction(() => {
      this.assertNameAvailable(environment.projectId, name);
      const updated = this.persist(environment, { name });
      this.events.dispatch({
        type: 'EnvironmentNameUpdated',
        environment: updated,
        oldValue: environment.name,
        newValue: name,
      });
      return updated;
    });
  }

  setKind(environment: Environment, kind: EnvironmentKind): Environment {
    if (environment.kind === kind) return environment;
    return this.database.transaction(() => {
      const updated = this.persist(environment, { kind });
      this.events.dispatch({
        type: 'EnvironmentKindUpdated',
        environment: updated,
        oldValue: environment.kind,
        newValue: kind,
      });
      return updated;
    });
  }

  setBaseUrl(environment: Environment, baseUrl: string): Environment {
    if (environment.baseUrl === baseUrl) return environment;
    return this.database.transaction(() => {
      const updated = this.persist(environment, { baseUrl });
      this.events.dispatch({
        type: 'EnvironmentBaseUrlUpdated',
        environment: updated,
        oldValue: environment.baseUrl,
        newValue: baseUrl,
      });
      return updated;
    });
  }

  setAllowedDomains(environment: Environment, allowedDomains: string[]): Environment {
    const normalized = normalizeDomains(allowedDomains);
    if (sameList(environment.allowedDomains, normalized)) return environment;
    return this.database.transaction(() => {
      const updated = this.persist(environment, { allowedDomains: normalized });
      this.events.dispatch({
        type: 'EnvironmentAllowedDomainsUpdated',
        environment: updated,
        oldValue: environment.allowedDomains,
        newValue: normalized,
      });
      return updated;
    });
  }

  setRestrictNavigation(environment: Environment, restrictNavigation: boolean): Environment {
    if (environment.restrictNavigation === restrictNavigation) return environment;
    return this.database.transaction(() => {
      const updated = this.persist(environment, { restrictNavigation });
      this.events.dispatch({
        type: 'EnvironmentNavigationRestrictionUpdated',
        environment: updated,
        oldValue: environment.restrictNavigation,
        newValue: restrictNavigation,
      });
      return updated;
    });
  }

  delete(environment: Environment): WithReleasedSecrets<Environment> {
    return this.database.transaction(() => {
      const releasedSecretRefs = this.variables.listSecretRefsByEnvironment(environment.id);
      this.environments.delete(environment.id);
      this.events.dispatch({ type: 'EnvironmentDeleted', environment });
      return { value: environment, releasedSecretRefs };
    });
  }

  /**
   * Creates or updates a variable by name. Turning a secret into a plain
   * variable releases its keychain entry; secret values never reach here.
   */
  setVariable(data: SetEnvironmentVariableData): WithReleasedSecrets<EnvironmentVariable> {
    return this.database.transaction(() => {
      this.get(data.environmentId);
      const existing = this.variables.findByEnvironmentAndName(data.environmentId, data.name);
      const now = this.clock.now();

      if (!existing) {
        const variable: EnvironmentVariable = {
          id: newId(),
          environmentId: data.environmentId,
          name: data.name,
          isSecret: data.isSecret,
          value: data.isSecret ? null : data.value,
          secretRef: data.isSecret ? buildSecretRef(newId()) : null,
          createdAt: now,
          updatedAt: now,
        };
        this.variables.insert(variable);
        this.events.dispatch({ type: 'EnvironmentVariableCreated', variable });
        return { value: variable, releasedSecretRefs: [] };
      }

      // A secret staying secret changes nothing here: its value lives in the keychain.
      const unchanged = data.isSecret
        ? existing.isSecret
        : !existing.isSecret && existing.value === data.value;
      if (unchanged) {
        return { value: existing, releasedSecretRefs: [] };
      }

      const secretRef = data.isSecret ? buildSecretRef(newId()) : null;
      const value = data.isSecret ? null : data.value;
      this.variables.update(existing.id, { isSecret: data.isSecret, value, secretRef }, now);
      const variable: EnvironmentVariable = {
        ...existing,
        isSecret: data.isSecret,
        value,
        secretRef,
        updatedAt: now,
      };
      this.events.dispatch({
        type: 'EnvironmentVariableValueUpdated',
        variable,
        previous: existing,
      });
      return {
        value: variable,
        releasedSecretRefs: existing.secretRef ? [existing.secretRef] : [],
      };
    });
  }

  deleteVariable(id: string): WithReleasedSecrets<EnvironmentVariable> {
    return this.database.transaction(() => {
      const variable = this.variables.findById(id);
      if (!variable) {
        throw EngineError.notFound(ErrorCode.VariableNotFound, 'Variable', id);
      }
      this.variables.delete(id);
      this.events.dispatch({ type: 'EnvironmentVariableDeleted', variable });
      return {
        value: variable,
        releasedSecretRefs: variable.secretRef ? [variable.secretRef] : [],
      };
    });
  }

  private assertNameAvailable(projectId: string, name: string): void {
    if (this.environments.findByProjectAndName(projectId, name)) {
      throw new EngineError(ErrorCode.EnvironmentNameTaken, `Environment name "${name}" in use`);
    }
  }

  private persist(environment: Environment, columns: EnvironmentColumns): Environment {
    const updatedAt = this.clock.now();
    this.environments.update(environment.id, columns, updatedAt);
    return { ...environment, ...columns, updatedAt };
  }
}
