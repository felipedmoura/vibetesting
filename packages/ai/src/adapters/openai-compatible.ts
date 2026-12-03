import { AiError, AiErrorKey } from '../provider.ts';
import type { ModelProvider, ModelReply, ModelRequest } from '../provider.ts';
import { asRecord, count, postJson, type AdapterConfig } from './http.ts';

export const OPENAI_BASE_URL = 'https://api.openai.com/v1';

/** Chat Completions API: OpenAI, Azure gateways, LM Studio and other compatible servers. */
export class OpenAiCompatibleProvider implements ModelProvider {
  readonly id = 'openai-compatible';

  constructor(private readonly config: AdapterConfig) {}

  async complete(request: ModelRequest): Promise<ModelReply> {
    const body = asRecord(
      await postJson(
        this.config,
        '/chat/completions',
        this.config.apiKey ? { authorization: `Bearer ${this.config.apiKey}` } : {},
        {
          model: this.config.model,
          max_tokens: request.maxOutputTokens,
          messages: [{ role: 'system', content: request.system }, ...request.messages],
        },
        request.signal,
      ),
    );
    const choices = Array.isArray(body['choices']) ? (body['choices'] as unknown[]) : [];
    const message = asRecord(asRecord(choices[0] ?? {})['message'] ?? {});
    const text = message['content'];
    if (typeof text !== 'string' || text === '') throw new AiError(AiErrorKey.BadReply);
    const usage = asRecord(body['usage'] ?? {});
    return {
      text,
      usage: {
        inputTokens: count(usage['prompt_tokens']),
        outputTokens: count(usage['completion_tokens']),
      },
    };
  }
}
