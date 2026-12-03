import { AiError, AiErrorKey } from '../provider.ts';
import type { ModelProvider, ModelReply, ModelRequest } from '../provider.ts';
import { asRecord, count, postJson, type AdapterConfig } from './http.ts';

export const OLLAMA_BASE_URL = 'http://localhost:11434';

/** A local Ollama server: nothing leaves the machine. */
export class OllamaProvider implements ModelProvider {
  readonly id = 'ollama';

  constructor(private readonly config: AdapterConfig) {}

  async complete(request: ModelRequest): Promise<ModelReply> {
    const body = asRecord(
      await postJson(
        this.config,
        '/api/chat',
        {},
        {
          model: this.config.model,
          stream: false,
          format: 'json',
          options: { num_predict: request.maxOutputTokens },
          messages: [{ role: 'system', content: request.system }, ...request.messages],
        },
        request.signal,
      ),
    );
    const text = asRecord(body['message'] ?? {})['content'];
    if (typeof text !== 'string' || text === '') throw new AiError(AiErrorKey.BadReply);
    return {
      text,
      usage: {
        inputTokens: count(body['prompt_eval_count']),
        outputTokens: count(body['eval_count']),
      },
    };
  }
}
