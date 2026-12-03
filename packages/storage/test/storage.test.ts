import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EnvironmentKind, LogAction } from '@vibetesting/contracts';
import {
  AuditLogRepository,
  Database,
  EnvironmentRepository,
  EnvironmentVariableRepository,
  PageSnapshotRepository,
  ProjectRepository,
  SettingsRepository,
  schemaVersion,
  type Environment,
  type Project,
} from '../src/index.ts';

const now = '2026-01-01T00:00:00.000Z';

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: randomUUID(),
    name: 'App',
    description: null,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeEnvironment(projectId: string, overrides: Partial<Environment> = {}): Environment {
  return {
    id: randomUUID(),
    projectId,
    name: 'Staging',
    kind: EnvironmentKind.Staging,
    baseUrl: 'https://staging.example.com',
    allowedDomains: ['auth.example.com'],
    restrictNavigation: true,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('storage', () => {
  let database: Database;
  let projects: ProjectRepository;
  let environments: EnvironmentRepository;
  let variables: EnvironmentVariableRepository;

  beforeEach(() => {
    database = Database.open(':memory:');
    projects = new ProjectRepository(database);
    environments = new EnvironmentRepository(database);
    variables = new EnvironmentVariableRepository(database);
  });

  afterEach(() => database.close());

  it('applies migrations up to the latest schema version', () => {
    expect(database.get<{ user_version: number }>('PRAGMA user_version')?.user_version).toBe(
      schemaVersion,
    );
  });

  it('keeps one snapshot per page and drops it with its environment', () => {
    const projects = new ProjectRepository(database);
    const environments = new EnvironmentRepository(database);
    const snapshots = new PageSnapshotRepository(database);
    const project = makeProject();
    projects.insert(project);
    const environment = makeEnvironment(project.id);
    environments.insert(environment);

    const save = (data: string, capturedAt: string) =>
      snapshots.save({ environmentId: environment.id, url: 'http://x/login', data, capturedAt });
    save('{"v":1}', now);
    save('{"v":2}', '2026-01-02T00:00:00.000Z');

    expect(snapshots.find(environment.id, 'http://x/login')).toMatchObject({
      data: '{"v":2}',
      capturedAt: '2026-01-02T00:00:00.000Z',
    });
    expect(snapshots.find(environment.id, 'http://x/other')).toBeUndefined();

    environments.delete(environment.id);
    expect(snapshots.find(environment.id, 'http://x/login')).toBeUndefined();
  });

  it('persists projects and counts environments', () => {
    const project = makeProject({ description: 'Main app' });
    projects.insert(project);
    environments.insert(makeEnvironment(project.id));

    expect(projects.findById(project.id)).toEqual(project);
    expect(projects.listWithEnvironmentCount()).toEqual([{ project, environmentCount: 1 }]);
  });

  it('updates only the given columns', () => {
    const project = makeProject({ description: 'keep me' });
    projects.insert(project);
    projects.update(project.id, { name: 'Renamed' }, '2026-02-01T00:00:00.000Z');

    expect(projects.findById(project.id)).toMatchObject({
      name: 'Renamed',
      description: 'keep me',
      updatedAt: '2026-02-01T00:00:00.000Z',
    });
  });

  it('round-trips allowed domains and enforces unique names per project', () => {
    const project = makeProject();
    projects.insert(project);
    const environment = makeEnvironment(project.id);
    environments.insert(environment);

    expect(environments.findById(environment.id)?.allowedDomains).toEqual(['auth.example.com']);
    expect(environments.findById(environment.id)?.restrictNavigation).toBe(true);

    environments.update(environment.id, { restrictNavigation: false }, now);
    expect(environments.findById(environment.id)?.restrictNavigation).toBe(false);
    expect(() => environments.insert(makeEnvironment(project.id))).toThrow(/UNIQUE/);
  });

  it('cascades project deletion and exposes secret refs before deleting', () => {
    const project = makeProject();
    projects.insert(project);
    const environment = makeEnvironment(project.id);
    environments.insert(environment);
    const secretRef = `vt-secret-${randomUUID()}`;
    variables.insert({
      id: randomUUID(),
      environmentId: environment.id,
      name: 'PASSWORD',
      value: null,
      isSecret: true,
      secretRef,
      createdAt: now,
      updatedAt: now,
    });

    expect(variables.listSecretRefsByProject(project.id)).toEqual([secretRef]);
    projects.delete(project.id);
    expect(environments.findById(environment.id)).toBeUndefined();
    expect(variables.listSecretRefsByEnvironment(environment.id)).toEqual([]);
  });

  it('rejects a secret variable that stores a value', () => {
    const project = makeProject();
    projects.insert(project);
    const environment = makeEnvironment(project.id);
    environments.insert(environment);

    expect(() =>
      variables.insert({
        id: randomUUID(),
        environmentId: environment.id,
        name: 'TOKEN',
        value: 'leaked',
        isSecret: true,
        secretRef: `vt-secret-${randomUUID()}`,
        createdAt: now,
        updatedAt: now,
      }),
    ).toThrow(/CHECK/);
  });

  it('rolls back the whole transaction, including nested savepoints', () => {
    const outer = makeProject();
    const inner = makeProject();

    expect(() =>
      database.transaction(() => {
        projects.insert(outer);
        database.transaction(() => projects.insert(inner));
        throw new Error('boom');
      }),
    ).toThrow('boom');

    expect(projects.findById(outer.id)).toBeUndefined();
    expect(projects.findById(inner.id)).toBeUndefined();
  });

  it('keeps a committed outer transaction when a nested one fails', () => {
    const outer = makeProject();
    database.transaction(() => {
      projects.insert(outer);
      expect(() =>
        database.transaction(() => {
          projects.insert(makeProject({ id: outer.id }));
        }),
      ).toThrow();
    });

    expect(projects.findById(outer.id)).toEqual(outer);
  });

  it('stores settings and an append-only audit log', () => {
    const settings = new SettingsRepository(database);
    settings.set('locale', 'pt');
    settings.set('locale', 'fr');
    expect(settings.get('locale')).toBe('fr');

    const audit = new AuditLogRepository(database);
    const id = randomUUID();
    audit.insert({
      id,
      action: LogAction.ProjectCreated,
      entityType: 'project',
      entityId: 'p1',
      oldValue: null,
      newValue: { name: 'App' },
      context: null,
      createdAt: now,
    });

    expect(audit.listByEntity('project', 'p1')[0]?.newValue).toEqual({ name: 'App' });
    expect(() => database.run("UPDATE audit_log SET action = 'x'")).toThrow(/append-only/);
  });
});
