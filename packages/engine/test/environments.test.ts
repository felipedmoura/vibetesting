import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  EnvironmentKind,
  ErrorCode,
  LogAction,
  RpcMethod,
  isSecretRef,
  type EnvironmentResource,
  type ProjectResource,
} from '@vibetesting/contracts';
import { createTestEngine, errorOf, resultOf, type TestEngine } from './helpers.ts';

describe('environments', () => {
  let test: TestEngine;
  let environment: EnvironmentResource;

  beforeEach(async () => {
    test = createTestEngine();
    const project = resultOf<ProjectResource>(
      await test.call(RpcMethod.ProjectsCreate, { name: 'App' }),
    );
    environment = resultOf<EnvironmentResource>(
      await test.call(RpcMethod.EnvironmentsCreate, {
        projectId: project.id,
        name: 'Staging',
        baseUrl: 'https://staging.example.com',
        allowedDomains: ['auth.example.com', 'auth.example.com', '*.cdn.example.com'],
      }),
    );
  });

  afterEach(() => test.close());

  const setVariable = (name: string, isSecret: boolean, value: string | null) =>
    test.call(RpcMethod.EnvironmentVariablesSet, {
      environmentId: environment.id,
      name,
      isSecret,
      value,
    });

  it('deduplicates allowed domains', () => {
    expect(environment.allowedDomains).toEqual(['auth.example.com', '*.cdn.example.com']);
  });

  it('updates fields independently and audits each change', async () => {
    const updated = resultOf<EnvironmentResource>(
      await test.call(RpcMethod.EnvironmentsUpdate, {
        id: environment.id,
        kind: EnvironmentKind.Production,
        baseUrl: 'https://app.example.com',
      }),
    );

    expect(updated).toMatchObject({
      name: 'Staging',
      kind: EnvironmentKind.Production,
      baseUrl: 'https://app.example.com',
    });
    expect(test.audit.listByEntity('environment', environment.id).map((e) => e.action)).toEqual([
      LogAction.EnvironmentCreated,
      LogAction.EnvironmentKindUpdated,
      LogAction.EnvironmentBaseUrlUpdated,
    ]);
  });

  it('restricts navigation by default and audits turning the restriction off', async () => {
    expect(environment.restrictNavigation).toBe(true);

    const updated = resultOf<EnvironmentResource>(
      await test.call(RpcMethod.EnvironmentsUpdate, {
        id: environment.id,
        restrictNavigation: false,
      }),
    );

    expect(updated.restrictNavigation).toBe(false);
    expect(test.audit.listByEntity('environment', environment.id).map((e) => e.action)).toEqual([
      LogAction.EnvironmentCreated,
      LogAction.EnvironmentNavigationRestrictionUpdated,
    ]);
  });

  it('rolls back every field when one update fails', async () => {
    const project = environment.projectId;
    await test.call(RpcMethod.EnvironmentsCreate, {
      projectId: project,
      name: 'Production',
      baseUrl: 'https://app.example.com',
    });

    const response = await test.call(RpcMethod.EnvironmentsUpdate, {
      id: environment.id,
      kind: EnvironmentKind.Development,
      name: 'Production',
    });

    expect(errorOf(response).data.key).toBe(ErrorCode.EnvironmentNameTaken);
    const [stored] = resultOf<EnvironmentResource[]>(
      await test.call(RpcMethod.EnvironmentsList, { projectId: project }),
    );
    expect(stored?.kind).toBe(EnvironmentKind.Staging);
  });

  it('stores plain variables and only a keychain reference for secrets', async () => {
    await setVariable('USER_EMAIL', false, 'qa@example.com');
    const result = resultOf<EnvironmentResource>(await setVariable('PASSWORD', true, null));

    const password = result.variables.find(({ name }) => name === 'PASSWORD');
    const email = result.variables.find(({ name }) => name === 'USER_EMAIL');
    expect(email).toMatchObject({ value: 'qa@example.com', isSecret: false, secretRef: null });
    expect(password).toMatchObject({ value: null, isSecret: true });
    expect(isSecretRef(password?.secretRef ?? '')).toBe(true);
  });

  it('never audits variable values', async () => {
    const result = resultOf<EnvironmentResource>(await setVariable('USER_EMAIL', false, 'a@b.c'));
    const entries = test.audit.listByEntity('environment_variable', result.variables[0]!.id);
    expect(JSON.stringify(entries)).not.toContain('a@b.c');
  });

  it('releases the keychain entry when a secret becomes plain or is deleted', async () => {
    const secret = resultOf<EnvironmentResource>(await setVariable('TOKEN', true, null));
    const firstRef = secret.variables[0]?.secretRef;

    const toPlain = await setVariable('TOKEN', false, 'public');
    expect(toPlain).toMatchObject({ releasedSecretRefs: [firstRef] });

    const backToSecret = resultOf<EnvironmentResource>(await setVariable('TOKEN', true, null));
    const secondRef = backToSecret.variables[0]?.secretRef;
    expect(secondRef).not.toBe(firstRef);

    const deleted = await test.call(RpcMethod.EnvironmentVariablesDelete, {
      id: backToSecret.variables[0]!.id,
    });
    expect(deleted).toMatchObject({ releasedSecretRefs: [secondRef] });
  });

  it('keeps the same reference when a secret is set again', async () => {
    const first = resultOf<EnvironmentResource>(await setVariable('TOKEN', true, null));
    const second = await setVariable('TOKEN', true, null);

    expect(second).not.toHaveProperty('releasedSecretRefs');
    expect(resultOf<EnvironmentResource>(second).variables[0]?.secretRef).toBe(
      first.variables[0]?.secretRef,
    );
  });

  it('releases all secrets of a deleted environment', async () => {
    const result = resultOf<EnvironmentResource>(await setVariable('TOKEN', true, null));
    const response = await test.call(RpcMethod.EnvironmentsDelete, { id: environment.id });
    expect(response).toMatchObject({
      releasedSecretRefs: [result.variables[0]?.secretRef],
    });
  });
});
