import type { Translate } from './step-summary';

/**
 * The engine reports what an assertion expected and found in English. The interface shows them in
 * the user's language by recognising the engine's fixed phrases and leaving values (texts, URLs,
 * counts) untouched. Anything unrecognised is shown as sent.
 */
const PHRASES: Record<string, string> = {
  visible: 'runs.outcome.visible',
  hidden: 'runs.outcome.hidden',
  'not visible or missing': 'runs.outcome.notVisibleOrMissing',
  'hidden or missing': 'runs.outcome.hiddenOrMissing',
  'no failed requests': 'runs.outcome.noFailedRequests',
  none: 'runs.outcome.none',
  'element not found': 'runs.outcome.elementNotFound',
};

const PATTERNS: [RegExp, (match: RegExpExecArray) => [string, Record<string, string>]][] = [
  [/^equals (".*")$/s, (m) => ['runs.outcome.equals', { value: m[1] ?? '' }]],
  [/^contains (".*")$/s, (m) => ['runs.outcome.contains', { value: m[1] ?? '' }]],
  [/^exactly (\d+)$/, (m) => ['runs.outcome.exactly', { n: m[1] ?? '' }]],
  [/^at least (\d+)$/, (m) => ['runs.outcome.atLeast', { n: m[1] ?? '' }]],
  [/^URL contains (.*)$/s, (m) => ['runs.outcome.urlContains', { value: m[1] ?? '' }]],
  [/^title contains (.*)$/s, (m) => ['runs.outcome.titleContains', { value: m[1] ?? '' }]],
  [
    /^(\d+) failed: (.*)$/s,
    (m) => ['runs.outcome.failedRequests', { n: m[1] ?? '', list: m[2] ?? '' }],
  ],
];

export function describeOutcomeText(t: Translate, text: string): string {
  const key = PHRASES[text];
  if (key) return t(key);
  for (const [pattern, build] of PATTERNS) {
    const match = pattern.exec(text);
    if (match) {
      const [patternKey, values] = build(match);
      return t(patternKey, { ...values, interpolation: { escapeValue: false } });
    }
  }
  return text;
}

export function describeOutcome(
  t: Translate,
  detail: { expected: string; actual: string },
): { expected: string; actual: string } {
  return {
    expected: describeOutcomeText(t, detail.expected),
    actual: describeOutcomeText(t, detail.actual),
  };
}
