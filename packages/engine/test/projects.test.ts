import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  EnvironmentKind,
  ErrorCode,
  LogAction,
  RpcMethod,
  type EnvironmentResource,
  type ProjectResource,
} from '@vibetesting/contracts';
import { createTestEngine, errorOf, resultOf, type TestEngine } from './helpers.ts';

describe('projects', () => {
  let test: TestEngine;

  beforeEach(() => {
    test = createTestEngine();
  });

  afterEach(() => test.close());

  async function createProject(): Promise<ProjectResource> {
    return resultOf<ProjectResource>(
      await test.call(RpcMethod.ProjectsCreate, {
        name: 'Minha Aplicação',
        description: 'Customer portal',
        initialEnvironment: { name: 'Staging', baseUrl: 'https://staging.example.com' },
      }),
    );
  }

  it('creates a project with its initial environment atomically and audits both', async () => {
    const project = await createProject();

    expect(project).toMatchObject({ name: 'Minha Aplicação', environmentCount: 1 });
    const environments = resultOf<EnvironmentResource[]>(
      await test.call(RpcMethod.EnvironmentsList, { projectId: project.id }),
    );
    expect(environments[0]).toMatchObject({
      name: 'Staging',
      kind: EnvironmentKind.Staging,
      baseUrl: 'https://staging.example.com',
    });
    expect(test.audit.listByEntity('project', project.id).map((entry) => entry.action)).toEqual([
      LogAction.ProjectCreated,
    ]);
  });

  it('rejects a duplicate environment name within a project', async () => {
    const project = await createProject();
    const duplicate = await test.call(RpcMethod.EnvironmentsCreate, {
      projectId: project.id,
      name: 'Staging',
      baseUrl: 'https://other.example.com',
    });

    expect(errorOf(duplicate).data.key).toBe(ErrorCode.EnvironmentNameTaken);
  });

  it('applies partial updates: absent unchanged, null clears', async () => {
    const project = await createProject();

    const renamed = resultOf<ProjectResource>(
      await test.call(RpcMethod.ProjectsUpdate, { id: project.id, name: 'Renamed' }),
    );
    expect(renamed).toMatchObject({ name: 'Renamed', description: 'Customer portal' });

    const cleared = resultOf<ProjectResource>(
      await test.call(RpcMethod.ProjectsUpdate, { id: project.id, description: null }),
    );
    expect(cleared).toMatchObject({ name: 'Renamed', description: null });

    const actions = test.audit.listByEntity('project', project.id);
    expect(actions.map((entry) => entry.action)).toEqual([
      LogAction.ProjectCreated,
      LogAction.ProjectNameUpdated,
      LogAction.ProjectDescriptionUpdated,
    ]);
    expect(actions[1]).toMatchObject({ oldValue: 'Minha Aplicação', newValue: 'Renamed' });
  });

  it('skips writes and events when a value does not change', async () => {
    const project = await createProject();
    await test.call(RpcMethod.ProjectsUpdate, { id: project.id, name: 'Minha Aplicação' });

    expect(test.audit.listByEntity('project', project.id)).toHaveLength(1);
  });

  it('deletes the project with its environments and releases their secrets', async () => {
    const project = await createProject();
    const [environment] = resultOf<EnvironmentResource[]>(
      await test.call(RpcMethod.EnvironmentsList, { projectId: project.id }),
    );
    const withSecret = resultOf<EnvironmentResource>(
      await test.call(RpcMethod.EnvironmentVariablesSet, {
        environmentId: environment!.id,
        name: 'PASSWORD',
        isSecret: true,
        value: null,
      }),
    );
    const secretRef = withSecret.variables[0]?.secretRef;

    const response = await test.call(RpcMethod.ProjectsDelete, { id: project.id });

    expect(response).toMatchObject({ result: { id: project.id }, releasedSecretRefs: [secretRef] });
    expect(errorOf(await test.call(RpcMethod.ProjectsGet, { id: project.id })).data.key).toBe(
      ErrorCode.ProjectNotFound,
    );
  });

  it('lists projects with environment counts', async () => {
    await createProject();
    const projects = resultOf<ProjectResource[]>(await test.call(RpcMethod.ProjectsList));
    expect(projects).toHaveLength(1);
    expect(projects[0]?.environmentCount).toBe(1);
  });
});
