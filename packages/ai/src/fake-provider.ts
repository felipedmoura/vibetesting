import { AiError, AiErrorKey } from './provider.ts';
import type { ModelProvider, ModelReply, ModelRequest } from './provider.ts';

/** Answers with scripted replies in order; used by tests and by the engine's test mode. */
export class ScriptedProvider implements ModelProvider {
  readonly id = 'scripted';
  readonly requests: Omit<ModelRequest, 'signal'>[] = [];
  private next = 0;

  constructor(private readonly replies: (string | AiError)[]) {}

  complete(request: ModelRequest): Promise<ModelReply> {
    this.requests.push({
      system: request.system,
      messages: structuredClone(request.messages),
      maxOutputTokens: request.maxOutputTokens,
    });
    const reply = this.replies[this.next] ?? this.replies.at(-1);
    this.next += 1;
    if (reply === undefined) return Promise.reject(new AiError(AiErrorKey.BadReply));
    if (reply instanceof AiError) return Promise.reject(reply);
    return Promise.resolve({ text: reply, usage: { inputTokens: 100, outputTokens: 50 } });
  }
}
