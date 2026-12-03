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

  describe('archiving', () => {
    const archive = async (kind: string, id: string, archived: boolean) =>
      resultOf<{ archivedAt: string | null }>(
        await test.call(RpcMethod.ArchiveSet, { kind, id, archived } as never),
      );

    it('hides nothing but flags the entity, restores it and audits both', async () => {
      const created = await createWorkflow();
      const first = await archive('workflow', created.id, true);
      expect(first.archivedAt).not.toBeNull();
      // Repeating keeps the original date and is not audited again.
      expect((await archive('workflow', created.id, true)).archivedAt).toBe(first.archivedAt);

      const listed = resultOf<WorkflowSummaryResource[]>(
        await test.call(RpcMethod.WorkflowsList, { projectId: project.id }),
      );
      expect(listed[0]?.archivedAt).toBe(first.archivedAt);

      expect((await archive('workflow', created.id, false)).archivedAt).toBeNull();
      expect(test.audit.listByEntity('workflow', created.id).map(({ action }) => action)).toEqual([
        LogAction.WorkflowCreated,
        LogAction.EntityArchived,
        LogAction.EntityRestored,
      ]);
    });

    it('refuses to run or record while the recording, environment or project is archived', async () => {
      const created = await createWorkflow();
      const runKey = async () =>
        errorOf(await test.call(RpcMethod.RunsStart, { workflowId: created.id })).data.key;

      await archive('workflow', created.id, true);
      expect(await runKey()).toBe(ErrorCode.RunArchived);
      await archive('workflow', created.id, false);

      await archive('environment', environment.id, true);
      expect(await runKey()).toBe(ErrorCode.RunArchived);
      expect(
        errorOf(await test.call(RpcMethod.RecorderStart, { environmentId: environment.id })).data
          .key,
      ).toBe(ErrorCode.EnvironmentArchived);
      await archive('environment', environment.id, false);

      await archive('project', project.id, true);
      expect(await runKey()).toBe(ErrorCode.RunArchived);
      const projects = resultOf<{ archivedAt: string | null }[]>(
        await test.call(RpcMethod.ProjectsList),
      );
      expect(projects[0]?.archivedAt).not.toBeNull();
    });

    it('reports unknown entities', async () => {
      expect(
        errorOf(
          await test.call(RpcMethod.ArchiveSet, {
            kind: 'workflow',
            id: randomUUID(),
            archived: true,
          }),
        ).data.key,
      ).toBe(ErrorCode.WorkflowNotFound);
    });
  });

  describe('folders', () => {
    interface Folder {
      id: string;
      parentId: string | null;
      name: string;
    }
    const createFolder = async (name: string, parentId: string | null = null) =>
      test.call(RpcMethod.FoldersCreate, { projectId: project.id, parentId, name });
    const folderOf = async (name: string, parentId: string | null = null) =>
      resultOf<Folder>(await createFolder(name, parentId));
    const list = async () =>
      resultOf<Folder[]>(await test.call(RpcMethod.FoldersList, { projectId: project.id }));

    it('nests folders, keeps sibling names unique and limits the depth', async () => {
      const root = await folderOf('Checkout');
      const child = await folderOf('Payments', root.id);
      expect(child.parentId).toBe(root.id);
      // The same name is fine under another parent, not beside its twin.
      await folderOf('Payments');
      expect(errorOf(await createFolder('payments', root.id)).data.key).toBe(
        ErrorCode.FolderNameTaken,
      );

      let parent = child;
      for (const name of ['L3', 'L4', 'L5']) parent = await folderOf(name, parent.id);
      expect(errorOf(await createFolder('L6', parent.id)).data.key).toBe(ErrorCode.FolderTooDeep);
      expect(await list()).toHaveLength(6);
    });

    it('renames and moves folders but never into themselves', async () => {
      const a = await folderOf('A');
      const b = await folderOf('B', a.id);
      const c = await folderOf('C', b.id);
      const move = async (id: string, parentId: string | null) =>
        test.call(RpcMethod.FoldersUpdate, { id, parentId });

      expect(errorOf(await move(a.id, c.id)).data.key).toBe(ErrorCode.FolderCycle);
      expect(errorOf(await move(a.id, a.id)).data.key).toBe(ErrorCode.FolderCycle);
      expect(resultOf<Folder>(await move(c.id, null)).parentId).toBeNull();
      expect(
        resultOf<Folder>(await test.call(RpcMethod.FoldersUpdate, { id: b.id, name: 'Renamed' }))
          .name,
      ).toBe('Renamed');

      // A subtree that would end up too deep is refused.
      const deep = await folderOf('Deep');
      let tip = deep;
      for (const name of ['d2', 'd3', 'd4']) tip = await folderOf(name, tip.id);
      expect(errorOf(await move(deep.id, b.id)).data.key).toBe(ErrorCode.FolderTooDeep);
      expect(
        errorOf(await test.call(RpcMethod.FoldersUpdate, { id: randomUUID(), name: 'x' })).data.key,
      ).toBe(ErrorCode.FolderNotFound);
    });

    it('moves recordings between folders and the root, and audits it', async () => {
      const folder = await folderOf('Smoke');
      const created = await createWorkflow();
      expect(created.folderId).toBeNull();
      const moved = resultOf<WorkflowResource>(
        await test.call(RpcMethod.WorkflowsUpdate, { id: created.id, folderId: folder.id }),
      );
      expect(moved.folderId).toBe(folder.id);
      expect(
        resultOf<WorkflowResource>(
          await test.call(RpcMethod.WorkflowsUpdate, { id: created.id, folderId: null }),
        ).folderId,
      ).toBeNull();
      expect(
        errorOf(
          await test.call(RpcMethod.WorkflowsUpdate, { id: created.id, folderId: randomUUID() }),
        ).data.key,
      ).toBe(ErrorCode.FolderNotFound);
      expect(test.audit.listByEntity('workflow', created.id).map(({ action }) => action)).toEqual([
        LogAction.WorkflowCreated,
        LogAction.WorkflowMoved,
        LogAction.WorkflowMoved,
      ]);
    });

    it('keeps the contents when a folder is deleted, moving them up one level', async () => {
      const outer = await folderOf('Outer');
      const inner = await folderOf('Inner', outer.id);
      const leaf = await folderOf('Leaf', inner.id);
      const created = await createWorkflow();
      await test.call(RpcMethod.WorkflowsUpdate, { id: created.id, folderId: inner.id });

      resultOf(await test.call(RpcMethod.FoldersDelete, { id: inner.id }));
      const left = await list();
      expect(left.map(({ name }) => name).sort()).toEqual(['Leaf', 'Outer']);
      expect(left.find(({ id }) => id === leaf.id)?.parentId).toBe(outer.id);
      expect(
        resultOf<WorkflowResource>(await test.call(RpcMethod.WorkflowsGet, { id: created.id }))
          .folderId,
      ).toBe(outer.id);
      expect(test.audit.listByEntity('folder', inner.id).map(({ action }) => action)).toEqual([
        LogAction.FolderCreated,
        LogAction.FolderDeleted,
      ]);
    });

    it('refuses a folder from another project', async () => {
      const other = resultOf<ProjectResource>(
        await test.call(RpcMethod.ProjectsCreate, { name: 'Other' }),
      );
      const foreign = resultOf<Folder>(
        await test.call(RpcMethod.FoldersCreate, {
          projectId: other.id,
          parentId: null,
          name: 'X',
        }),
      );
      const created = await createWorkflow();
      expect(
        errorOf(
          await test.call(RpcMethod.WorkflowsUpdate, { id: created.id, folderId: foreign.id }),
        ).data.key,
      ).toBe(ErrorCode.FolderOtherProject);
      expect(errorOf(await createFolder('Y', foreign.id)).data.key).toBe(
        ErrorCode.FolderOtherProject,
      );
    });
  });
});
