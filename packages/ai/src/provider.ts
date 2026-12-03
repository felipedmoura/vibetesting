/** One turn of a conversation with a model. */
export interface ModelMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ModelRequest {
  system: string;
  messages: ModelMessage[];
  maxOutputTokens: number;
  signal?: AbortSignal;
}

export interface ModelUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface ModelReply {
  text: string;
  usage: ModelUsage;
}

/** Why a model call failed, as a stable key the UI translates. */
export const AiErrorKey = {
  Unauthorized: 'errors.ai.unauthorized',
  RateLimited: 'errors.ai.rate_limited',
  Unreachable: 'errors.ai.unreachable',
  BadReply: 'errors.ai.bad_reply',
  InvalidDraft: 'errors.ai.invalid_draft',
  Cancelled: 'errors.ai.cancelled',
} as const;

export type AiErrorKey = (typeof AiErrorKey)[keyof typeof AiErrorKey];

/** Provider messages can echo prompt content, so only the key and a safe note travel. */
export class AiError extends Error {
  constructor(
    readonly key: AiErrorKey,
    message: string = key,
  ) {
    super(message);
    this.name = 'AiError';
  }
}

/** A language model behind a vendor API. Adapters implement it; tests script it. */
export interface ModelProvider {
  readonly id: string;
  complete(request: ModelRequest): Promise<ModelReply>;
}
