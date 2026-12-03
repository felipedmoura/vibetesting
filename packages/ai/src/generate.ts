import { AiError, AiErrorKey } from './provider.ts';
import type { ModelMessage, ModelProvider, ModelUsage } from './provider.ts';
import { parseDraft, type Draft } from './draft.ts';
import { reviewDraft, type DraftWarning } from './review.ts';
import { repairPrompt, systemPrompt, userPrompt } from './prompt.ts';
import type { DraftContext } from './context.ts';

export const MAX_REPAIRS = 2;
const MAX_OUTPUT_TOKENS = 4000;

export type DraftPhase = 'calling' | 'validating' | 'repairing';

export interface GenerateOptions {
  provider: ModelProvider;
  context: DraftContext;
  /** What the user wants: a new test, or a change to `context.currentSteps`. */
  instruction: string;
  /** Earlier turns of the conversation, oldest first. */
  history?: ModelMessage[];
  newId: () => string;
  signal?: AbortSignal;
  onPhase?: (phase: DraftPhase) => void;
}

export interface GenerateResult {
  draft: Draft;
  /** Doubts about the draft that do not block it. */
  warnings: DraftWarning[];
  usage: ModelUsage;
  /** The turns to pass as `history` to the next refinement. */
  transcript: ModelMessage[];
}

/**
 * Asks the model for a draft and validates it. Invalid answers are sent back with the problems, at
 * most {@link MAX_REPAIRS} times; the last failure surfaces as `errors.ai.invalid_draft`.
 */
export async function generateDraft(options: GenerateOptions): Promise<GenerateResult> {
  const { provider, context, signal } = options;
  const knownIds = new Set(context.currentSteps?.map(({ id }) => id));
  const messages: ModelMessage[] = [
    ...(options.history ?? []),
    { role: 'user', content: userPrompt(context, options.instruction) },
  ];
  const usage: ModelUsage = { inputTokens: 0, outputTokens: 0 };

  for (let attempt = 0; ; attempt += 1) {
    if (signal?.aborted) throw new AiError(AiErrorKey.Cancelled);
    options.onPhase?.(attempt === 0 ? 'calling' : 'repairing');
    const reply = await provider.complete({
      system: systemPrompt(),
      messages,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      ...(signal ? { signal } : {}),
    });
    usage.inputTokens += reply.usage.inputTokens;
    usage.outputTokens += reply.usage.outputTokens;
    messages.push({ role: 'assistant', content: reply.text });

    options.onPhase?.('validating');
    const parsed = parseDraft(reply.text, options.newId, knownIds);
    const review = parsed.success ? reviewDraft(parsed.draft, context) : undefined;
    const issues = parsed.success ? (review?.issues ?? []) : parsed.issues;
    if (parsed.success && issues.length === 0) {
      return {
        draft: parsed.draft,
        warnings: review?.warnings ?? [],
        usage,
        transcript: messages,
      };
    }
    if (attempt >= MAX_REPAIRS) throw new AiError(AiErrorKey.InvalidDraft);
    messages.push({ role: 'user', content: repairPrompt(issues) });
  }
}
