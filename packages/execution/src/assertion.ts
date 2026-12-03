import type { Locator, Page } from 'playwright-core';
import { RunErrorKey } from '@vibetesting/contracts';
import type { AssertCheck, Locator as Target, ValueSource } from '@vibetesting/workflow-schema';
import { candidatesOf, scopeOf, toPlaywrightLocator } from './locator-resolver.ts';
import type { NetworkRecorder } from './network-recorder.ts';
import { StepError } from './step-error.ts';

const POLL_INTERVAL_MS = 100;
/** Longest piece of page text kept in a failure message. */
const MAX_SHOWN = 200;
/** Probing must not wait on its own: the loop owns the deadline. */
const PROBE_TIMEOUT_MS = 250;

interface Probe {
  ok: boolean;
  expected: string;
  actual: string;
}

export interface AssertContext {
  page: Page;
  timeoutMs: number;
  resolveVariable(name: string): Promise<string | undefined>;
  network?: NetworkRecorder | undefined;
}

interface Expected {
  value: string;
  /** Set when the text comes from a variable: its value must not reach the history. */
  variableName: string | undefined;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const shorten = (text: string) =>
  text.length > MAX_SHOWN ? `${text.slice(0, MAX_SHOWN)}...` : text;

/**
 * Checks `check` against the page, retrying until the step timeout so slow rendering does not
 * fail it. The last value seen is reported on failure. Text taken from a variable is shown as
 * `$NAME` and its value is masked in the page text, so a secret never reaches the history.
 */
export async function runAssertion(check: AssertCheck, context: AssertContext): Promise<void> {
  const expected = await expectedText(check, context);
  const deadline = Date.now() + context.timeoutMs;
  let last: Probe;
  for (;;) {
    last = await probe(check, context, expected?.value);
    if (last.ok) return;
    if (Date.now() >= deadline) break;
    await sleep(POLL_INTERVAL_MS);
  }
  const mask = (text: string) =>
    expected?.variableName !== undefined && expected.value !== ''
      ? text.split(expected.value).join('***')
      : text;
  throw new StepError(RunErrorKey.AssertionFailed, 'Assertion failed', {
    expected:
      expected?.variableName !== undefined
        ? last.expected.replace(expected.value, `$${expected.variableName}`)
        : last.expected,
    actual: shorten(mask(last.actual)),
  });
}

async function expectedText(
  check: AssertCheck,
  context: AssertContext,
): Promise<Expected | undefined> {
  if (check.kind !== 'text' && check.kind !== 'value') return undefined;
  return resolveSource(check.expected, context);
}

async function resolveSource(source: ValueSource, context: AssertContext): Promise<Expected> {
  if (source.kind === 'text') return { value: source.text, variableName: undefined };
  const value = await context.resolveVariable(source.name);
  if (value === undefined) {
    throw new StepError(RunErrorKey.VariableMissing, `Variable ${source.name} is unset`);
  }
  return { value, variableName: source.name };
}

/** First candidate of the target that matches something; the preferred one when none does. */
async function present(page: Page, target: Target): Promise<Locator> {
  const inside = scopeOf(page, target);
  const candidates = candidatesOf(target).map((candidate) =>
    toPlaywrightLocator(inside, candidate),
  );
  for (const locator of candidates) {
    if ((await locator.count().catch(() => 0)) > 0) return locator.first();
  }
  return (candidates[0] as Locator).first();
}

async function isVisible(page: Page, target: Target): Promise<boolean> {
  return (await present(page, target)).isVisible({ timeout: PROBE_TIMEOUT_MS }).catch(() => false);
}

async function probe(
  check: AssertCheck,
  context: AssertContext,
  wanted: string | undefined,
): Promise<Probe> {
  const { page } = context;
  switch (check.kind) {
    case 'noFailedRequests': {
      const failures = context.network?.failures(check.urlContains) ?? [];
      const shown = failures
        .slice(0, 3)
        .map((entry) => `${entry.method} ${entry.url} (${entry.status ?? 'no response'})`);
      return {
        ok: failures.length === 0,
        expected: 'no failed requests',
        actual:
          failures.length === 0
            ? 'none'
            : `${failures.length} failed: ${shown.join('; ')}${failures.length > 3 ? '; ...' : ''}`,
      };
    }
    case 'visible': {
      const visible = await isVisible(page, check.target);
      return {
        ok: visible,
        expected: 'visible',
        actual: visible ? 'visible' : 'not visible or missing',
      };
    }
    case 'hidden': {
      const visible = await isVisible(page, check.target);
      return {
        ok: !visible,
        expected: 'hidden or missing',
        actual: visible ? 'visible' : 'hidden',
      };
    }
    case 'text': {
      const text = await (
        await present(page, check.target)
      )
        .innerText({ timeout: PROBE_TIMEOUT_MS })
        .catch(() => undefined);
      const expected = wanted ?? '';
      const ok =
        text !== undefined &&
        (check.match === 'equals' ? text.trim() === expected : text.includes(expected));
      return {
        ok,
        expected: `${check.match} "${expected}"`,
        actual: text === undefined ? 'element not found' : `"${text.trim()}"`,
      };
    }
    case 'value': {
      const value = await (
        await present(page, check.target)
      )
        .inputValue({ timeout: PROBE_TIMEOUT_MS })
        .catch(() => undefined);
      const expected = wanted ?? '';
      return {
        ok: value === expected,
        expected: `"${expected}"`,
        actual: value === undefined ? 'element not found' : `"${value}"`,
      };
    }
    case 'count': {
      const inside = scopeOf(page, check.target);
      let found = 0;
      for (const candidate of candidatesOf(check.target)) {
        found = await toPlaywrightLocator(inside, candidate)
          .count()
          .catch(() => 0);
        if (found > 0) break;
      }
      const ok = check.comparison === 'equals' ? found === check.n : found >= check.n;
      return {
        ok,
        expected: `${check.comparison === 'equals' ? 'exactly' : 'at least'} ${check.n}`,
        actual: String(found),
      };
    }
    case 'url': {
      const url = page.url();
      return {
        ok: url.includes(check.contains),
        expected: `URL contains ${check.contains}`,
        actual: url,
      };
    }
    case 'title': {
      const title = await page.title().catch(() => '');
      return {
        ok: title.includes(check.contains),
        expected: `title contains ${check.contains}`,
        actual: title,
      };
    }
  }
}
