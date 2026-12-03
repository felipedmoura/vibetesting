import {
  AiError,
  AiErrorKey,
  DEFAULT_BASE_URLS,
  createProvider,
  generateDraft,
  type ContextPage,
  type DraftContext,
  type ModelMessage,
  type ModelProvider,
  type ProviderKind,
} from '@vibetesting/ai';
import {
  AiSharing,
  ErrorCode,
  RpcNotification,
  ShellMethod,
  type AiCancelResource,
  type AiDraftData,
  type AiDraftResource,
  type AiTestResource,
} from '@vibetesting/contracts';
import { newId } from '../clock.ts';
import { EngineError } from '../errors.ts';
import type { EventBus } from '../events/event-bus.ts';
import type { Logger } from '../logger.ts';
import type { Notifier } from '../rpc/notifier.ts';
import type { ShellClient } from '../rpc/shell-client.ts';
import type { ActiveProvider, AiSettingsService } from './ai-settings-service.ts';
import type { EnvironmentService } from './environment-service.ts';
import type { PageInspectorService } from './page-inspector-service.ts';

/** Builds the model client; replaced in tests so no network or key is needed. */
export type ProviderFactory = (active: ActiveProvider, apiKey: string | undefined) => ModelProvider;

export const defaultProviderFactory: ProviderFactory = (active, apiKey) =>
  createProvider(active.kind as ProviderKind, {
    model: active.model,
    baseUrl:
      active.baseUrl === '' ? DEFAULT_BASE_URLS[active.kind as ProviderKind] : active.baseUrl,
    ...(apiKey ? { apiKey } : {}),
  });

/** Conversations kept in memory so a draft can be refined; never written to disk. */
const MAX_CONVERSATIONS = 5;

const KNOWN_AI_ERRORS = new Set<string>(Object.values(AiErrorKey));

export class AiBuilderService {
  private running: AbortController | undefined;
  private readonly conversations = new Map<string, ModelMessage[]>();

  constructor(
    private readonly settings: AiSettingsService,
    private readonly environments: EnvironmentService,
    private readonly pages: PageInspectorService,
    private readonly shell: ShellClient,
    private readonly events: EventBus,
    private readonly notifier: Notifier,
    private readonly logger: Logger,
    private readonly providerFactory: ProviderFactory = defaultProviderFactory,
  ) {}

  async draft(data: AiDraftData): Promise<AiDraftResource> {
    const active = this.settings.active();
    const environment = this.environments.getWithVariables(data.environmentId);
    const { sharing } = this.settings.get();

    const wantsPages = data.pageUrls.length > 0 && sharing !== AiSharing.Never;
    if (wantsPages && !active.isLocal && sharing === AiSharing.Ask && !data.shareConfirmed) {
      throw new EngineError(ErrorCode.AiConsentRequired, 'Sharing page readings needs consent');
    }
    const pages = wantsPages ? this.readPages(data.environmentId, data.pageUrls) : [];

    const context: DraftContext = {
      environmentName: environment.environment.name,
      baseUrl: environment.environment.baseUrl,
      variables: environment.variables.map(({ name, isSecret }) => ({ name, secret: isSecret })),
      pages,
      ...(data.steps ? { currentSteps: data.steps } : {}),
    };

    return this.withProvider(active, data.environmentId, async (provider, signal) => {
      const conversationId = data.conversationId ?? newId();
      const result = await generateDraft({
        provider,
        context,
        instruction: data.instruction,
        history: this.conversations.get(conversationId) ?? [],
        newId,
        signal,
        onPhase: (phase) => this.notifier.notify(RpcNotification.AiProgress, { phase }),
      });
      this.remember(conversationId, result.transcript);
      return {
        resource: {
          conversationId,
          name: result.draft.name,
          steps: result.draft.steps,
          notes: result.draft.notes,
          needsInput: result.draft.needsInput,
          warnings: result.warnings,
          sharedPageUrls: pages.map(({ url }) => url),
          usage: result.usage,
        },
        usage: result.usage,
      };
    });
  }

  /** A tiny request to check the address, model and key. */
  async test(): Promise<AiTestResource> {
    const active = this.settings.active();
    await this.withProvider(active, undefined, async (provider, signal) => {
      await provider.complete({
        system: 'Answer with the single word OK.',
        messages: [{ role: 'user', content: 'Ping' }],
        maxOutputTokens: 16,
        signal,
      });
      return { resource: undefined, usage: { inputTokens: 0, outputTokens: 0 } };
    });
    return { ok: true };
  }

  cancel(): AiCancelResource {
    if (!this.running) return { cancelled: false };
    this.running.abort();
    return { cancelled: true };
  }

  /** Runs one provider call at a time, with the key read for this call only. */
  private async withProvider<T>(
    active: ActiveProvider,
    environmentId: string | undefined,
    work: (
      provider: ModelProvider,
      signal: AbortSignal,
    ) => Promise<{ resource: T; usage: { inputTokens: number; outputTokens: number } }>,
  ): Promise<T> {
    if (this.running) throw new EngineError(ErrorCode.AiBusy, 'An AI request is already running');
    const controller = new AbortController();
    this.running = controller;
    let releaseKey: () => void = () => undefined;
    let outcome = 'ok';
    let usage = { inputTokens: 0, outputTokens: 0 };
    try {
      const apiKey = await this.readKey(active);
      if (apiKey) releaseKey = this.logger.trackSecret(apiKey);
      const done = await work(this.providerFactory(active, apiKey), controller.signal);
      usage = done.usage;
      return done.resource;
    } catch (error) {
      const mapped = this.toEngineError(error);
      outcome = mapped.code;
      throw mapped;
    } finally {
      releaseKey();
      this.running = undefined;
      if (environmentId) {
        this.events.dispatch({
          type: 'AiDraftRequested',
          provider: active.kind,
          model: active.model,
          outcome,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          environmentId,
        });
      }
    }
  }

  private async readKey(active: ActiveProvider): Promise<string | undefined> {
    try {
      const { values } = await this.shell.request(ShellMethod.SecretsGet, {
        refs: [active.apiKeyRef],
      });
      const key = values[active.apiKeyRef];
      if (typeof key === 'string' && key !== '') return key;
    } catch (error) {
      this.logger.warn('Could not read the AI key from the shell', { error });
    }
    if (active.needsApiKey) {
      throw new EngineError(ErrorCode.AiNotConfigured, 'The API key is not set');
    }
    return undefined;
  }

  private readPages(environmentId: string, urls: string[]): ContextPage[] {
    const pages: ContextPage[] = [];
    for (const url of urls) {
      const reading = this.pages.snapshot(environmentId, url);
      if (!reading) continue;
      pages.push({
        url: reading.url,
        title: reading.title,
        fields: reading.forms.flatMap((form) =>
          form.fields.map(({ kind, label, name, placeholder, required, options, locator }) => ({
            kind,
            label,
            name,
            placeholder,
            required,
            options,
            locator,
          })),
        ),
      });
    }
    return pages;
  }

  private remember(conversationId: string, transcript: ModelMessage[]): void {
    this.conversations.delete(conversationId);
    this.conversations.set(conversationId, transcript);
    for (const oldest of this.conversations.keys()) {
      if (this.conversations.size <= MAX_CONVERSATIONS) break;
      this.conversations.delete(oldest);
    }
  }

  private toEngineError(error: unknown): EngineError {
    if (error instanceof EngineError) return error;
    if (error instanceof AiError && KNOWN_AI_ERRORS.has(error.key)) {
      return new EngineError(error.key as ErrorCode, error.key);
    }
    this.logger.error('AI request failed', { error });
    return new EngineError(ErrorCode.Internal, 'AI request failed');
  }
}
