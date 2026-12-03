import type { ModelProvider } from '../provider.ts';
import { AnthropicProvider, ANTHROPIC_BASE_URL } from './anthropic.ts';
import type { AdapterConfig } from './http.ts';
import { OllamaProvider, OLLAMA_BASE_URL } from './ollama.ts';
import { OpenAiCompatibleProvider, OPENAI_BASE_URL } from './openai-compatible.ts';

export const ProviderKind = {
  Anthropic: 'anthropic',
  OpenAiCompatible: 'openai-compatible',
  Ollama: 'ollama',
} as const;

export type ProviderKind = (typeof ProviderKind)[keyof typeof ProviderKind];

export const DEFAULT_BASE_URLS: Record<ProviderKind, string> = {
  [ProviderKind.Anthropic]: ANTHROPIC_BASE_URL,
  [ProviderKind.OpenAiCompatible]: OPENAI_BASE_URL,
  [ProviderKind.Ollama]: OLLAMA_BASE_URL,
};

/** Local providers keep the data on this machine and need no key. */
export const NEEDS_API_KEY: Record<ProviderKind, boolean> = {
  [ProviderKind.Anthropic]: true,
  [ProviderKind.OpenAiCompatible]: false,
  [ProviderKind.Ollama]: false,
};

export function createProvider(kind: ProviderKind, config: AdapterConfig): ModelProvider {
  switch (kind) {
    case ProviderKind.Anthropic:
      return new AnthropicProvider(config);
    case ProviderKind.OpenAiCompatible:
      return new OpenAiCompatibleProvider(config);
    case ProviderKind.Ollama:
      return new OllamaProvider(config);
  }
}

export { AnthropicProvider, OllamaProvider, OpenAiCompatibleProvider };
export type { AdapterConfig };
