import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AiError, AiErrorKey, ScriptedProvider } from '@vibetesting/ai';
import {
  AiProviderKind,
  AiSharing,
  ErrorCode,
  LogAction,
  RpcMethod,
  RpcNotification,
  ShellMethod,
  isSecretRef,
  type AiDraftResource,
  type AiSettingsResource,
  type EnvironmentResource,
  type PageInspectionResource,
  type ProjectResource,
} from '@vibetesting/contracts';
import { PageSnapshotRepository } from '@vibetesting/storage';
import type { ShellClient } from '../src/rpc/shell-client.ts';
import { createTestEngine, errorOf, resultOf, type TestEngine } from './helpers.ts';

const reply = JSON.stringify({
  name: 'Login',
  steps: [
    { type: 'navigate', url: '/login' },
    {
      type: 'fill',
      target: { strategy: 'label', value: 'Email' },
      value: { kind: 'variable', name: 'EMAIL' },
    },
  ],
  notes: ['Assumed the field is labelled Email'],
});

const PAGE_URL = 'https://staging.example.com/login';

describe('AI test builder', () => {
  let test: TestEngine;
  let environment: EnvironmentResource;
  let provider: ScriptedProvider;
  let keyRequests: string[][];
  let seenKeys: (string | undefined)[];

  const shell: ShellClient = {
    request: (method, params) => {
      if (method !== ShellMethod.SecretsGet) return Promise.reject(new Error('unexpected'));
      const { refs } = params as { refs: string[] };
      keyRequests.push(refs);
      return Promise.resolve({
        values: Object.fromEntries(refs.map((ref) => [ref, 'sk-test-key'])),
      });
    },
  } as ShellClient;

  beforeEach(async () => {
    keyRequests = [];
    seenKeys = [];
    provider = new ScriptedProvider([reply]);
    test = createTestEngine({
      shell,
      aiProviderFactory: (_active, apiKey) => {
        seenKeys.push(apiKey);
        return provider;
      },
    });
    const project = resultOf<ProjectResource>(
      await test.call(RpcMethod.ProjectsCreate, { name: 'App' }),
    );
    environment = resultOf<EnvironmentResource>(
      await test.call(RpcMethod.EnvironmentsCreate, {
        projectId: project.id,
        name: 'Staging',
        baseUrl: 'https://staging.example.com',
      }),
    );
    await test.call(RpcMethod.EnvironmentVariablesSet, {
      environmentId: environment.id,
      name: 'EMAIL',
      isSecret: false,
      value: 'a@b.c',
    });
  });

  afterEach(() => test.close());

  const configure = (data: Record<string, unknown>) =>
    test.call(RpcMethod.AiSettingsUpdate, data as never);
  const draft = (extra: Record<string, unknown> = {}) =>
    test.call(RpcMethod.AiDraft, {
      environmentId: environment.id,
      instruction: 'log in',
      ...extra,
    } as never);

  const seedPage = () =>
    new PageSnapshotRepository(test.database).save({
      environmentId: environment.id,
      url: PAGE_URL,
      capturedAt: '2026-01-01T00:00:00.000Z',
      data: JSON.stringify({
        url: PAGE_URL,
        title: 'Login',
        capturedAt: '2026-01-01T00:00:00.000Z',
        screenshot: null,
        forms: [
          {
            inForm: true,
            fields: [
              {
                kind: 'email',
                label: 'Email',
                name: 'email',
                placeholder: null,
                required: true,
                options: [],
                locator: { strategy: 'label', value: 'Email', fallbacks: [] },
                suggestedName: 'EMAIL',
                box: null,
              },
            ],
          },
        ],
      } satisfies PageInspectionResource),
    });

  it('lists the three providers with key references and safe defaults', async () => {
    const current = resultOf<AiSettingsResource>(await test.call(RpcMethod.AiSettingsGet));
    expect(current.activeProvider).toBeNull();
    expect(current.sharing).toBe(AiSharing.Ask);
    expect(current.providers.map(({ kind }) => kind)).toEqual(Object.values(AiProviderKind));
    for (const item of current.providers) expect(isSecretRef(item.apiKeyRef)).toBe(true);
    expect(current.providers.find(({ kind }) => kind === 'ollama')).toMatchObject({
      isLocal: true,
      needsApiKey: false,
    });
    // References stay stable between reads.
    const again = resultOf<AiSettingsResource>(await test.call(RpcMethod.AiSettingsGet));
    expect(again.providers.map(({ apiKeyRef }) => apiKeyRef)).toEqual(
      current.providers.map(({ apiKeyRef }) => apiKeyRef),
    );
  });

  it('updates settings, keeps the key reference and audits without secrets', async () => {
    const before = resultOf<AiSettingsResource>(await test.call(RpcMethod.AiSettingsGet));
    const updated = resultOf<AiSettingsResource>(
      await configure({
        activeProvider: 'anthropic',
        sharing: 'never',
        providers: [{ kind: 'anthropic', model: 'claude-x', baseUrl: '' }],
      }),
    );
    expect(updated.activeProvider).toBe('anthropic');
    expect(updated.providers[0]).toMatchObject({ model: 'claude-x' });
    expect(updated.providers[0]?.apiKeyRef).toBe(before.providers[0]?.apiKeyRef);
    const entries = test.audit.listByEntity('ai', 'settings');
    expect(entries.map(({ action }) => action)).toEqual([LogAction.AiSettingsUpdated]);
    expect(JSON.stringify(entries)).not.toContain(updated.providers[0]?.apiKeyRef);
    expect(
      errorOf(
        await configure({ providers: [{ kind: 'anthropic', model: 'm', baseUrl: 'ftp://x' }] }),
      ).data,
    ).toBeDefined();
  });

  it('needs a provider before drafting', async () => {
    expect(errorOf(await draft()).data).toMatchObject({ key: ErrorCode.AiNotConfigured });
    await configure({ activeProvider: 'anthropic' });
    expect(resultOf<AiDraftResource>(await draft()).name).toBe('Login');
  });

  it('fails as not configured when the shell has no key for a cloud provider', async () => {
    const bare = createTestEngine({ aiProviderFactory: () => provider });
    const project = resultOf<ProjectResource>(
      await bare.call(RpcMethod.ProjectsCreate, { name: 'P' }),
    );
    const env = resultOf<EnvironmentResource>(
      await bare.call(RpcMethod.EnvironmentsCreate, {
        projectId: project.id,
        name: 'E',
        baseUrl: 'https://e.example.com',
      }),
    );
    await bare.call(RpcMethod.AiSettingsUpdate, { activeProvider: 'anthropic' });
    const response = await bare.call(RpcMethod.AiDraft, {
      environmentId: env.id,
      instruction: 'x',
    });
    expect(errorOf(response).data).toMatchObject({ key: ErrorCode.AiNotConfigured });
    await bare.close();
  });

  it('drafts a workflow, reads the key from the shell and audits usage only', async () => {
    await configure({ activeProvider: 'anthropic' });
    const result = resultOf<AiDraftResource>(await draft());
    expect(result.steps).toHaveLength(2);
    expect(result.notes).toEqual(['Assumed the field is labelled Email']);
    expect(result.usage).toEqual({ inputTokens: 100, outputTokens: 50 });
    expect(seenKeys).toEqual(['sk-test-key']);
    expect(keyRequests).toHaveLength(1);
    expect(test.notifications.map(({ method }) => method)).toContain(RpcNotification.AiProgress);

    const entries = test.audit.listByEntity('ai', 'draft');
    expect(entries.map(({ action }) => action)).toEqual([LogAction.AiDraftRequested]);
    const stored = JSON.stringify(entries);
    expect(stored).not.toContain('sk-test-key');
    expect(stored).not.toContain('log in');
    expect(test.logs.join('\n')).not.toContain('sk-test-key');
  });

  it('refines a conversation with the current steps', async () => {
    await configure({ activeProvider: 'anthropic' });
    const first = resultOf<AiDraftResource>(await draft());
    resultOf<AiDraftResource>(
      await draft({
        conversationId: first.conversationId,
        steps: first.steps,
        instruction: 'also wait',
      }),
    );
    const sent = provider.requests[1]?.messages ?? [];
    expect(sent).toHaveLength(3);
    expect(sent.at(-1)?.content).toContain(first.steps[0]?.id);
  });

  it('maps provider failures to translatable error codes', async () => {
    await configure({ activeProvider: 'anthropic' });
    provider = new ScriptedProvider([new AiError(AiErrorKey.RateLimited)]);
    expect(errorOf(await draft()).data).toMatchObject({ key: ErrorCode.AiRateLimited });
    provider = new ScriptedProvider(['not json']);
    expect(errorOf(await draft()).data).toMatchObject({ key: ErrorCode.AiInvalidDraft });
    const outcomes = test.audit.listByEntity('ai', 'draft').map((entry) => entry.newValue);
    expect(JSON.stringify(outcomes)).toContain(ErrorCode.AiRateLimited);
  });

  it('asks consent before sharing page readings with a cloud provider', async () => {
    await configure({ activeProvider: 'anthropic' });
    seedPage();
    expect(errorOf(await draft({ pageUrls: [PAGE_URL] })).data).toMatchObject({
      key: ErrorCode.AiConsentRequired,
    });
    expect(provider.requests).toHaveLength(0);

    const agreed = resultOf<AiDraftResource>(
      await draft({ pageUrls: [PAGE_URL], shareConfirmed: true }),
    );
    expect(agreed.sharedPageUrls).toEqual([PAGE_URL]);
    expect(provider.requests[0]?.messages[0]?.content).toContain('<page-data>');
  });

  it('honours the sharing setting and exempts local providers', async () => {
    seedPage();
    await configure({ activeProvider: 'anthropic', sharing: 'never' });
    const never = resultOf<AiDraftResource>(await draft({ pageUrls: [PAGE_URL] }));
    expect(never.sharedPageUrls).toEqual([]);
    expect(provider.requests[0]?.messages[0]?.content).not.toContain('<page-data>');

    await configure({ sharing: 'always' });
    expect(resultOf<AiDraftResource>(await draft({ pageUrls: [PAGE_URL] })).sharedPageUrls).toEqual(
      [PAGE_URL],
    );

    await configure({ sharing: 'ask', activeProvider: 'ollama' });
    expect(resultOf<AiDraftResource>(await draft({ pageUrls: [PAGE_URL] })).sharedPageUrls).toEqual(
      [PAGE_URL],
    );
  });

  it('allows one request at a time and cancels it', async () => {
    await configure({ activeProvider: 'ollama' });
    let release: () => void = () => undefined;
    provider = new ScriptedProvider([reply]);
    const slow = provider.complete.bind(provider);
    provider.complete = async (request) => {
      await new Promise<void>((resolve) => {
        release = resolve;
        request.signal?.addEventListener('abort', () => resolve());
      });
      if (request.signal?.aborted) throw new AiError(AiErrorKey.Cancelled);
      return slow(request);
    };
    const first = draft();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(errorOf(await draft()).data).toMatchObject({ key: ErrorCode.AiBusy });
    const cancelled = resultOf<{ cancelled: boolean }>(await test.call(RpcMethod.AiCancel));
    expect(cancelled.cancelled).toBe(true);
    expect(errorOf(await first).data).toMatchObject({ key: ErrorCode.AiCancelled });
    release();
    expect(resultOf<{ cancelled: boolean }>(await test.call(RpcMethod.AiCancel)).cancelled).toBe(
      false,
    );
  });

  it('tests the connection', async () => {
    await configure({ activeProvider: 'ollama' });
    expect(resultOf<{ ok: boolean }>(await test.call(RpcMethod.AiTest))).toEqual({ ok: true });
  });

  it('lists pages with a stored reading', async () => {
    seedPage();
    const pages = resultOf<{ url: string; title: string }[]>(
      await test.call(RpcMethod.PagesList, { environmentId: environment.id }),
    );
    expect(pages).toEqual([expect.objectContaining({ url: PAGE_URL, title: 'Login' })]);
  });
});
