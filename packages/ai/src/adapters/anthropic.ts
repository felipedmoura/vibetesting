import { AiError, AiErrorKey } from '../provider.ts';
import type { ModelProvider, ModelReply, ModelRequest } from '../provider.ts';
import { asRecord, count, postJson, type AdapterConfig } from './http.ts';

export const ANTHROPIC_BASE_URL = 'https://api.anthropic.com';
const API_VERSION = '2023-06-01';

/** Anthropic Messages API. */
export class AnthropicProvider implements ModelProvider {
  readonly id = 'anthropic';

  constructor(private readonly config: AdapterConfig) {}

  async complete(request: ModelRequest): Promise<ModelReply> {
    const body = asRecord(
      await postJson(
        this.config,
        '/v1/messages',
        {
          'x-api-key': this.config.apiKey ?? '',
          'anthropic-version': API_VERSION,
        },
        {
          model: this.config.model,
          max_tokens: request.maxOutputTokens,
          system: request.system,
          messages: request.messages,
        },
        request.signal,
      ),
    );
    const content = Array.isArray(body['content']) ? (body['content'] as unknown[]) : [];
    const text = content
      .map((part) => asRecord(part))
      .filter((part) => part['type'] === 'text' && typeof part['text'] === 'string')
      .map((part) => part['text'] as string)
      .join('');
    if (text === '') throw new AiError(AiErrorKey.BadReply);
    const usage = asRecord(body['usage'] ?? {});
    return {
      text,
      usage: {
        inputTokens: count(usage['input_tokens']),
        outputTokens: count(usage['output_tokens']),
      },
    };
  }
}
