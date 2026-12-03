import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EnvironmentKind, RunStatus, RunStepStatus } from '@vibetesting/contracts';
import {
  Database,
  EnvironmentRepository,
  ProjectRepository,
  WorkflowRepository,
  WorkflowRunRepository,
  WorkflowVersionRepository,
  schemaVersion,
  type WorkflowRecord,
} from '../src/index.ts';

const now = '2026-01-01T00:00:00.000Z';

describe('workflow storage', () => {
  let database: Database;
  let workflows: WorkflowRepository;
  let versions: WorkflowVersionRepository;
  let runs: WorkflowRunRepository;
  let projects: ProjectRepository;
  let environments: EnvironmentRepository;
  let projectId: string;
  let environmentId: string;

  function makeWorkflow(overrides: Partial<WorkflowRecord> = {}): WorkflowRecord {
    return {
      id: randomUUID(),
      projectId,
      environmentId,
      name: 'Login',
      folderId: null,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
      ...overrides,
    };
  }

  beforeEach(() => {
    database = Database.open(':memory:');
    workflows = new WorkflowRepository(database);
    versions = new WorkflowVersionRepository(database);
    runs = new WorkflowRunRepository(database);
    projects = new ProjectRepository(database);
    environments = new EnvironmentRepository(database);
    projectId = randomUUID();
    environmentId = randomUUID();
    projects.insert({
      id: projectId,
      name: 'App',
      description: null,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    environments.insert({
      id: environmentId,
      projectId,
      name: 'Staging',
      kind: EnvironmentKind.Staging,
      baseUrl: 'https://staging.example.com',
      allowedDomains: [],
      restrictNavigation: true,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    });
  });

  afterEach(() => database.close());

  it('is created by migration 2 or later', () => {
    expect(schemaVersion).toBeGreaterThanOrEqual(2);
  });

  it('stores workflows and enforces unique names per project', () => {
    const workflow = makeWorkflow();
    workflows.insert(workflow);
    expect(workflows.findById(workflow.id)).toEqual(workflow);
    expect(workflows.findByProjectAndName(projectId, 'Login')?.id).toBe(workflow.id);
    expect(workflows.listByProject(projectId)).toHaveLength(1);
    expect(() => workflows.insert(makeWorkflow())).toThrow();

    workflows.updateName(workflow.id, 'Sign in', '2026-01-02T00:00:00.000Z');
    expect(workflows.findById(workflow.id)).toMatchObject({
      name: 'Sign in',
      updatedAt: '2026-01-02T00:00:00.000Z',
    });
  });

  it('appends immutable versions numbered from 1', () => {
    const workflow = makeWorkflow();
    workflows.insert(workflow);

    expect(versions.findLatest(workflow.id)).toBeUndefined();
    const first = versions.append(workflow.id, randomUUID(), '{"a":1}', now);
    const second = versions.append(workflow.id, randomUUID(), '{"a":2}', now);

    expect([first.version, second.version]).toEqual([1, 2]);
    expect(versions.findLatest(workflow.id)?.dslJson).toBe('{"a":2}');
    expect(versions.find(workflow.id, 1)?.dslJson).toBe('{"a":1}');
    expect(versions.listByWorkflow(workflow.id).map(({ version }) => version)).toEqual([2, 1]);
    expect(() =>
      database.run('UPDATE workflow_versions SET dsl_json = :json WHERE id = :id', {
        json: '{}',
        id: first.id,
      }),
    ).toThrow(/append-only/);
  });

  it('records runs with per-step results', () => {
    const workflow = makeWorkflow();
    workflows.insert(workflow);
    const runId = randomUUID();
    runs.insert({
      id: runId,
      workflowId: workflow.id,
      version: 1,
      status: RunStatus.Running,
      startedAt: now,
      finishedAt: null,
      batchId: null,
      datasetRow: null,
    });
    runs.insertStep({
      runId,
      stepId: 'step-1',
      position: 0,
      status: RunStepStatus.Passed,
      errorKey: null,
      detail: null,
      screenshotPath: null,
      usedFallback: false,
    });
    runs.insertStep({
      runId,
      stepId: 'step-2',
      position: 1,
      status: RunStepStatus.Failed,
      errorKey: 'errors.run.locator_not_found',
      detail: null,
      screenshotPath: 'screenshots/run/step-2.png',
      usedFallback: true,
    });
    runs.finish(runId, RunStatus.Failed, '2026-01-01T00:00:05.000Z');

    expect(runs.findById(runId)).toMatchObject({
      status: RunStatus.Failed,
      finishedAt: '2026-01-01T00:00:05.000Z',
    });
    expect(
      runs
        .listSteps(runId)
        .map(({ stepId, status, usedFallback }) => [stepId, status, usedFallback]),
    ).toEqual([
      ['step-1', 'passed', false],
      ['step-2', 'failed', true],
    ]);
    expect(runs.listByWorkflow(workflow.id)).toHaveLength(1);
    expect(() =>
      database.run("UPDATE workflow_runs SET status = 'bogus' WHERE id = :id", { id: runId }),
    ).toThrow();
  });

  it('cascades deletes from environment and project down to runs', () => {
    const workflow = makeWorkflow();
    workflows.insert(workflow);
    versions.append(workflow.id, randomUUID(), '{}', now);
    const runId = randomUUID();
    runs.insert({
      id: runId,
      workflowId: workflow.id,
      version: 1,
      status: RunStatus.Passed,
      startedAt: now,
      finishedAt: now,
      batchId: null,
      datasetRow: null,
    });
    runs.insertStep({
      runId,
      stepId: 's',
      position: 0,
      status: RunStepStatus.Passed,
      errorKey: null,
      detail: null,
      screenshotPath: null,
      usedFallback: false,
    });

    environments.delete(environmentId);

    expect(workflows.findById(workflow.id)).toBeUndefined();
    expect(versions.listByWorkflow(workflow.id)).toEqual([]);
    expect(runs.findById(runId)).toBeUndefined();
    expect(runs.listSteps(runId)).toEqual([]);
  });
});
