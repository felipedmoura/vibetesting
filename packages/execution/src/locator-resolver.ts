import type { Frame, Locator, Page } from 'playwright-core';
import { RunErrorKey } from '@vibetesting/contracts';
import {
  LocatorStrategy,
  type Locator as TargetLocator,
  type LocatorCandidate,
} from '@vibetesting/workflow-schema';
import { StepError } from './step-error.ts';

/** Anything that can build locators: a page or one of its frames. */
export type LocatorScope = Page | Frame;

type AriaRole = Parameters<Page['getByRole']>[0];

const POLL_INTERVAL_MS = 100;

/**
 * Maps one DSL locator candidate to a Playwright locator. All text matches are
 * exact, so a candidate either identifies an element precisely or not at all.
 */
export function toPlaywrightLocator(scope: LocatorScope, candidate: LocatorCandidate): Locator {
  switch (candidate.strategy) {
    case LocatorStrategy.Role:
      return scope.getByRole(candidate.value as AriaRole, {
        ...(candidate.name === undefined ? {} : { name: candidate.name, exact: true }),
      });
    case LocatorStrategy.Label:
      return scope.getByLabel(candidate.value, { exact: true });
    case LocatorStrategy.Text:
      return scope.getByText(candidate.value, { exact: true });
    case LocatorStrategy.TestId:
      return scope.getByTestId(candidate.value);
    case LocatorStrategy.Css:
      return scope.locator(candidate.value);
  }
}

/** The preferred candidate first, then the verified fallbacks, in order. */
export function candidatesOf(target: TargetLocator): LocatorCandidate[] {
  const { fallbacks, ...primary } = target;
  return [primary, ...fallbacks];
}

export interface ResolvedLocator {
  locator: Locator;
  candidate: LocatorCandidate;
  /** True when the preferred candidate did not match and a fallback was used. */
  usedFallback: boolean;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Finds the one element a target refers to. Candidates are tried in priority
 * order and re-polled until `timeoutMs`, so slow pages still resolve. Only a
 * candidate matching exactly one element is accepted: zero matches means the
 * page changed, several matches means the target is ambiguous. Neither is
 * guessed; the step fails with a specific key instead.
 */
export async function resolveLocator(
  scope: LocatorScope,
  target: TargetLocator,
  timeoutMs: number,
): Promise<ResolvedLocator> {
  const candidates = candidatesOf(target);
  const deadline = Date.now() + timeoutMs;

  for (;;) {
    let ambiguous = false;
    for (const [index, candidate] of candidates.entries()) {
      const locator = toPlaywrightLocator(scope, candidate);
      // A navigating page can throw while counting; treat it as "not there yet".
      const matches = await locator.count().catch(() => 0);
      if (matches === 1) return { locator, candidate, usedFallback: index > 0 };
      if (matches > 1) ambiguous = true;
    }
    if (Date.now() >= deadline) {
      throw new StepError(
        ambiguous ? RunErrorKey.LocatorAmbiguous : RunErrorKey.LocatorNotFound,
        ambiguous ? 'Several elements match the target' : 'No element matches the target',
      );
    }
    await sleep(POLL_INTERVAL_MS);
  }
}
