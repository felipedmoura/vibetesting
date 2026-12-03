import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ErrorCode,
  LogAction,
  RpcMethod,
  type EnvironmentResource,
  type ProjectResource,
  type WorkflowResource,
  type WorkflowSummaryResource,
} from '@vibetesting/contracts';
import { createTestEngine, errorOf, resultOf, type TestEngine } from './helpers.ts';

const locator = { strategy: 'role', value: 'button', name: 'Entrar' };
const navigate = (url: string) => ({ id: randomUUID(), type: 'navigate', url }) as const;
const click = () => ({ id: randomUUID(), type: 'click', target: locator }) as const;

describe('workflows', () => {
  let test: TestEngine;
  let project: ProjectResource;
  let environment: EnvironmentResource;

  async function createWorkflow(name = 'Login', steps: unknown[] = [navigate('/login')]) {
    return resultOf<WorkflowResource>(
      await test.call(RpcMethod.WorkflowsCreate, {
        environmentId: environment.id,
        name,
        steps,
      } as never),
    );
  }

  beforeEach(async () => {
    test = createTestEngine();
    project = resultOf<ProjectResource>(await test.call(RpcMethod.ProjectsCreate, { name: 'App' }));
    environment = resultOf<EnvironmentResource>(
      await test.call(RpcMethod.EnvironmentsCreate, {
        projectId: project.id,
        name: 'Staging',
        kind: 'staging',
        baseUrl: 'https://staging.example.com',
      }),
    );
  });

  afterEach(() => test.close());

  it('creates a workflow at version 1 and audits it', async () => {
    const created = await createWorkflow();

    expect(created).toMatchObject({
      name: 'Login',
      projectId: project.id,
      environmentId: environment.id,
      latestVersion: 1,
      stepCount: 1,
      workflow: { schemaVersion: 1, id: created.id, name: 'Login' },
    });
    expect(test.audit.listByEntity('workflow', created.id).map(({ action }) => action)).toEqual([
      LogAction.WorkflowCreated,
    ]);
  });

  it('applies step defaults and returns the document on get', async () => {
    const created = await createWorkflow('Click', [click()]);
    const fetched = resultOf<WorkflowResource>(
      await test.call(RpcMethod.WorkflowsGet, { id: created.id }),
    );
    expect(fetched.workflow.steps[0]).toMatchObject({
      type: 'click',
      enabled: true,
      button: 'left',
      doubleClick: false,
    });
  });

  it('saves a new version only when the steps change', async () => {
    const created = await createWorkflow();
    const same = resultOf<WorkflowResource>(
      await test.call(RpcMethod.WorkflowsUpdate, {
        id: created.id,
        steps: created.workflow.steps,
      } as never),
    );
    expect(same.latestVersion).toBe(1);

    const changed = resultOf<WorkflowResource>(
      await test.call(RpcMethod.WorkflowsUpdate, {
        id: created.id,
        steps: [...created.workflow.steps, click()],
      } as never),
    );
    expect(changed).toMatchObject({ latestVersion: 2, stepCount: 2 });
    expect(test.audit.listByEntity('workflow', created.id).map(({ action }) => action)).toEqual([
      LogAction.WorkflowCreated,
      LogAction.WorkflowVersionSaved,
    ]);
  });

  it('renames without creating a version and keeps the document name in sync', async () => {
    const created = await createWorkflow();
    const renamed = resultOf<WorkflowResource>(
      await test.call(RpcMethod.WorkflowsUpdate, { id: created.id, name: 'Sign in' }),
    );
    expect(renamed).toMatchObject({ name: 'Sign in', latestVersion: 1 });
    expect(renamed.workflow.name).toBe('Sign in');

    const fetched = resultOf<WorkflowResource>(
      await test.call(RpcMethod.WorkflowsGet, { id: created.id }),
    );
    expect(fetched.workflow.name).toBe('Sign in');
  });

  it('lists workflows by project as summaries', async () => {
    await createWorkflow('A');
    await createWorkflow('B', []);
    const list = resultOf<WorkflowSummaryResource[]>(
      await test.call(RpcMethod.WorkflowsList, { projectId: project.id }),
    );
    expect(list.map(({ name, stepCount }) => [name, stepCount])).toEqual([
      ['A', 1],
      ['B', 0],
    ]);
    expect(list[0]).not.toHaveProperty('workflow');
  });

  it('rejects duplicate names and duplicate step ids', async () => {
    await createWorkflow('Login');
    expect(
      errorOf(
        await test.call(RpcMethod.WorkflowsCreate, {
          environmentId: environment.id,
          name: 'Login',
        }),
      ).data.key,
    ).toBe(ErrorCode.WorkflowNameTaken);

    const step = navigate('/');
    const response = await test.call(RpcMethod.WorkflowsCreate, {
      environmentId: environment.id,
      name: 'Dup',
      steps: [step, step],
    } as never);
    expect(errorOf(response).data).toMatchObject({
      key: ErrorCode.Validation,
      issues: [{ path: 'steps', key: 'validation.workflow.duplicate_step_id' }],
    });
  });

  it('rejects invalid steps at the RPC boundary', async () => {
    const response = await test.call(RpcMethod.WorkflowsCreate, {
      environmentId: environment.id,
      name: 'Bad',
      steps: [{ id: randomUUID(), type: 'navigate', url: 'javascript:alert(1)' }],
    } as never);
    expect(errorOf(response).data.key).toBe(ErrorCode.Validation);
  });

  it('reports unknown ids and environments', async () => {
    expect(errorOf(await test.call(RpcMethod.WorkflowsGet, { id: randomUUID() })).data.key).toBe(
      ErrorCode.WorkflowNotFound,
    );
    expect(
      errorOf(
        await test.call(RpcMethod.WorkflowsCreate, { environmentId: randomUUID(), name: 'X' }),
      ).data.key,
    ).toBe(ErrorCode.EnvironmentNotFound);
  });

  it('deletes a workflow and audits it', async () => {
    const created = await createWorkflow();
    resultOf(await test.call(RpcMethod.WorkflowsDelete, { id: created.id }));
    expect(errorOf(await test.call(RpcMethod.WorkflowsGet, { id: created.id })).data.key).toBe(
      ErrorCode.WorkflowNotFound,
    );
    expect(test.audit.listByEntity('workflow', created.id).map(({ action }) => action)).toEqual([
      LogAction.WorkflowCreated,
      LogAction.WorkflowDeleted,
    ]);
  });

  it('removes workflows when their environment is deleted', async () => {
    const created = await createWorkflow();
    resultOf(await test.call(RpcMethod.EnvironmentsDelete, { id: environment.id }));
    expect(errorOf(await test.call(RpcMethod.WorkflowsGet, { id: created.id })).data.key).toBe(
      ErrorCode.WorkflowNotFound,
    );
  });

  it('exports a Playwright test with a safe file name and the variables it needs', async () => {
    const created = await createWorkflow('Entrar: "rápido"', [
      navigate('/login'),
      {
        id: randomUUID(),
        type: 'fill',
        target: locator,
        value: { kind: 'variable', name: 'PASSWORD' },
      },
    ]);
    const exported = resultOf<{
      fileName: string;
      content: string;
      environmentVariables: string[];
    }>(await test.call(RpcMethod.WorkflowsExport, { id: created.id }));
    expect(exported.fileName).toBe('entrar-rapido.spec.ts');
    expect(exported.environmentVariables).toEqual(['PASSWORD']);
    expect(exported.content).toContain('https://staging.example.com');
    expect(exported.content).toContain('env("PASSWORD")');

    expect(errorOf(await test.call(RpcMethod.WorkflowsExport, { id: randomUUID() })).data.key).toBe(
      ErrorCode.WorkflowNotFound,
    );
  });
});
