import type { Frame, Locator, Page } from 'playwright-core';
import { LocatorStrategy, type LocatorCandidate } from '@vibetesting/workflow-schema';

/** Anything that can build locators: a page or one of its frames. */
export type LocatorScope = Page | Frame;

type AriaRole = Parameters<Page['getByRole']>[0];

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
