import { describe, expect, it } from 'vitest';
import {
  EnvironmentKind,
  ValidationKey,
  createProjectDataSchema,
  setEnvironmentVariableDataSchema,
  updateProjectDataSchema,
  isSecretRef,
  buildSecretRef,
} from '../src/index.ts';

const uuid = '0b6f1a52-3c2d-4e8f-9a1b-2c3d4e5f6a7b';

describe('createProjectDataSchema', () => {
  it('applies defaults to the project and its initial environment', () => {
    const data = createProjectDataSchema.parse({
      name: '  Minha Aplicação ',
      initialEnvironment: { name: 'Staging', baseUrl: 'https://staging.example.com' },
    });

    expect(data.name).toBe('Minha Aplicação');
    expect(data.description).toBeNull();
    expect(data.initialEnvironment).toEqual({
      name: 'Staging',
      kind: EnvironmentKind.Staging,
      baseUrl: 'https://staging.example.com',
      allowedDomains: [],
      restrictNavigation: true,
    });
  });

  it('rejects non-http urls and malformed domains with translation keys', () => {
    const result = createProjectDataSchema.safeParse({
      name: 'App',
      initialEnvironment: {
        name: 'Prod',
        baseUrl: 'file:///etc/passwd',
        allowedDomains: ['ok.example.com', 'bad domain'],
      },
    });

    expect(result.success).toBe(false);
    const messages = result.error?.issues.map((issue) => issue.message);
    expect(messages).toContain(ValidationKey.InvalidUrl);
    expect(messages).toContain(ValidationKey.InvalidDomain);
  });

  it('rejects unknown fields', () => {
    expect(createProjectDataSchema.safeParse({ name: 'A', extra: true }).success).toBe(false);
  });
});

describe('updateProjectDataSchema', () => {
  it('distinguishes absent fields from explicit null', () => {
    const absent = updateProjectDataSchema.parse({ id: uuid });
    const cleared = updateProjectDataSchema.parse({ id: uuid, description: null });

    expect('description' in absent).toBe(false);
    expect(cleared.description).toBeNull();
  });
});

describe('setEnvironmentVariableDataSchema', () => {
  it('refuses secret values travelling to the engine', () => {
    const result = setEnvironmentVariableDataSchema.safeParse({
      environmentId: uuid,
      name: 'PASSWORD',
      isSecret: true,
      value: 'hunter2',
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(ValidationKey.SecretValueNotAllowed);
  });

  it('requires a value for plain variables', () => {
    const result = setEnvironmentVariableDataSchema.safeParse({
      environmentId: uuid,
      name: 'USER_EMAIL',
      isSecret: false,
      value: null,
    });

    expect(result.success).toBe(false);
  });
});

describe('secret refs', () => {
  it('builds and recognizes references', () => {
    expect(isSecretRef(buildSecretRef(uuid))).toBe(true);
    expect(isSecretRef('other-service-key')).toBe(false);
  });
});
