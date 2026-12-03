import {
  AiProviderKind,
  ErrorCode,
  aiProviderKinds,
  aiSharingModes,
  AiSharing,
  buildSecretRef,
  type AiProviderResource,
  type AiSettingsResource,
  type UpdateAiSettingsData,
} from '@vibetesting/contracts';
import { DEFAULT_BASE_URLS, NEEDS_API_KEY } from '@vibetesting/ai';
import type { Database, SettingsRepository } from '@vibetesting/storage';
import { newId } from '../clock.ts';
import { EngineError } from '../errors.ts';
import type { EventBus } from '../events/event-bus.ts';

const SETTING_KEY = 'ai';

const DEFAULT_MODELS: Record<AiProviderKind, string> = {
  [AiProviderKind.Anthropic]: 'claude-sonnet-5-5',
  [AiProviderKind.OpenAiCompatible]: 'gpt-4o-mini',
  [AiProviderKind.Ollama]: 'llama3.1',
};

interface StoredProvider {
  model: string;
  baseUrl: string;
  apiKeyRef: string;
}

interface StoredSettings {
  activeProvider: AiProviderKind | null;
  sharing: AiSharing;
  providers: Partial<Record<AiProviderKind, StoredProvider>>;
}

/** What a draft request needs to call the active provider. */
export interface ActiveProvider {
  kind: AiProviderKind;
  model: string;
  baseUrl: string;
  apiKeyRef: string;
  needsApiKey: boolean;
  isLocal: boolean;
}

/** Hosts that never leave this machine. */
export function isLocalAddress(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
  } catch {
    return false;
  }
}

/**
 * Provider choice, models, addresses and the page-sharing mode. API keys are not stored here:
 * each provider has a keychain reference, and only the shell reads or writes the key (ADR 0006).
 */
export class AiSettingsService {
  constructor(
    private readonly database: Database,
    private readonly settings: SettingsRepository,
    private readonly events: EventBus,
  ) {}

  get(): AiSettingsResource {
    const stored = this.load();
    return {
      activeProvider: stored.activeProvider,
      sharing: stored.sharing,
      providers: aiProviderKinds.map((kind) => this.resource(kind, stored)),
    };
  }

  update(data: UpdateAiSettingsData): AiSettingsResource {
    return this.database.transaction(() => {
      const stored = this.load();
      if (data.activeProvider !== undefined) stored.activeProvider = data.activeProvider;
      if (data.sharing !== undefined) stored.sharing = data.sharing;
      for (const provider of data.providers ?? []) {
        const current = this.providerOf(provider.kind, stored);
        stored.providers[provider.kind] = {
          ...current,
          model: provider.model,
          baseUrl: provider.baseUrl,
        };
      }
      this.settings.set(SETTING_KEY, JSON.stringify(stored));
      this.events.dispatch({
        type: 'AiSettingsUpdated',
        activeProvider: stored.activeProvider,
        sharing: stored.sharing,
      });
      return this.get();
    });
  }

  /** The provider the builder talks to, or `errors.ai.not_configured`. */
  active(): ActiveProvider {
    const stored = this.load();
    const kind = stored.activeProvider;
    if (kind === null) {
      throw new EngineError(ErrorCode.AiNotConfigured, 'No AI provider is selected');
    }
    const { model, baseUrl, apiKeyRef, needsApiKey, isLocal } = this.resource(kind, stored);
    if (model === '') throw new EngineError(ErrorCode.AiNotConfigured, 'No model is set');
    return { kind, model, baseUrl, apiKeyRef, needsApiKey, isLocal };
  }

  private resource(kind: AiProviderKind, stored: StoredSettings): AiProviderResource {
    const provider = this.providerOf(kind, stored);
    const baseUrl = provider.baseUrl === '' ? DEFAULT_BASE_URLS[kind] : provider.baseUrl;
    return {
      kind,
      model: provider.model,
      baseUrl: provider.baseUrl,
      defaultBaseUrl: DEFAULT_BASE_URLS[kind],
      apiKeyRef: provider.apiKeyRef,
      needsApiKey: NEEDS_API_KEY[kind],
      isLocal: kind === AiProviderKind.Ollama || isLocalAddress(baseUrl),
    };
  }

  /** A provider's stored values; a missing one is created with a fresh key reference. */
  private providerOf(kind: AiProviderKind, stored: StoredSettings): StoredProvider {
    const existing = stored.providers[kind];
    if (existing) return existing;
    const created = {
      model: DEFAULT_MODELS[kind],
      baseUrl: '',
      apiKeyRef: buildSecretRef(newId()),
    };
    stored.providers[kind] = created;
    // Persisted at once: the reference must stay the same until the user changes the key.
    this.settings.set(SETTING_KEY, JSON.stringify(stored));
    return created;
  }

  private load(): StoredSettings {
    const empty: StoredSettings = {
      activeProvider: null,
      sharing: AiSharing.Ask,
      providers: {},
    };
    const raw = this.settings.get(SETTING_KEY);
    if (raw === undefined) return empty;
    try {
      const parsed = JSON.parse(raw) as Partial<StoredSettings>;
      return {
        activeProvider: aiProviderKinds.includes(parsed.activeProvider as AiProviderKind)
          ? (parsed.activeProvider as AiProviderKind)
          : null,
        sharing: aiSharingModes.includes(parsed.sharing as AiSharing)
          ? (parsed.sharing as AiSharing)
          : AiSharing.Ask,
        providers: parsed.providers ?? {},
      };
    } catch {
      return empty;
    }
  }
}
