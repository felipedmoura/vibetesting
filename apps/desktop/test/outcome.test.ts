import { describe, expect, it } from 'vitest';
import { describeOutcome } from '../src/lib/outcome.ts';
import { describeLocator } from '../src/lib/step-summary.ts';

// A tiny stand-in for i18next: returns the key, with values appended.
const t = (key: string, options?: Record<string, unknown>) =>
  `${key}${options?.value !== undefined ? `|${String(options.value)}` : ''}${
    options?.n !== undefined ? `|${String(options.n)}` : ''
  }${options?.role !== undefined ? `|${String(options.role)}` : ''}`;

describe('describeOutcome', () => {
  it('translates the fixed phrases the engine sends', () => {
    expect(describeOutcome(t, { expected: 'visible', actual: 'not visible or missing' })).toEqual({
      expected: 'runs.outcome.visible',
      actual: 'runs.outcome.notVisibleOrMissing',
    });
  });

  it('keeps values and translates the wrapper', () => {
    expect(describeOutcome(t, { expected: 'contains "Hi"', actual: '"Bye"' })).toEqual({
      expected: 'runs.outcome.contains|"Hi"',
      actual: '"Bye"',
    });
    expect(describeOutcome(t, { expected: 'at least 3', actual: '1' }).expected).toBe(
      'runs.outcome.atLeast|3',
    );
  });

  it('leaves unknown text untouched', () => {
    expect(describeOutcome(t, { expected: 'something else', actual: 'x' }).expected).toBe(
      'something else',
    );
  });
});

describe('describeLocator roles', () => {
  it('looks the role up in the translations', () => {
    expect(describeLocator(t, { strategy: 'role', value: 'button', fallbacks: [] } as never)).toBe(
      'steps.locator.role|steps.roles.button',
    );
  });
});
