import { RunErrorKey } from '@vibetesting/contracts';

/** A step failed for a reason the user can act on; `key` is a translation key. */
export class StepError extends Error {
  constructor(
    readonly key: RunErrorKey,
    message: string,
    /** What an assertion expected and found; shown in the run history. */
    readonly detail?: { expected: string; actual: string },
  ) {
    super(message);
    this.name = 'StepError';
  }
}

/** Maps any error thrown while executing a step to a stable, translatable key. */
export function toStepError(error: unknown): StepError {
  if (error instanceof StepError) return error;
  const message = error instanceof Error ? error.message : String(error);
  const name = error instanceof Error ? error.name : '';
  if (name === 'TimeoutError') return new StepError(RunErrorKey.StepTimeout, message);
  if (message.includes('ERR_BLOCKED_BY_CLIENT')) {
    return new StepError(RunErrorKey.NavigationBlocked, message);
  }
  return new StepError(RunErrorKey.StepFailed, message);
}
