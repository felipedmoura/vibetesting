import type { Page } from 'playwright-core';
import { RunErrorKey } from '@vibetesting/contracts';
import { TabTarget } from '@vibetesting/workflow-schema';
import { StepError } from './step-error.ts';

const POLL_INTERVAL_MS = 50;

/**
 * Follows the tabs a run opens. Pages that open while the run goes on are queued;
 * a `switchTab new` step takes the oldest one, `previous` goes back to the tab that
 * opened the current one. Steps always act on {@link active}.
 */
export class TabTracker {
  private readonly stack: Page[];
  private readonly opened: Page[] = [];
  private readonly onPage = (page: Page) => {
    this.opened.push(page);
  };

  constructor(private readonly first: Page) {
    this.stack = [first];
    first.context().on('page', this.onPage);
  }

  get active(): Page {
    return this.stack.at(-1) ?? this.first;
  }

  async switchTo(to: TabTarget, timeoutMs: number): Promise<void> {
    const page = to === TabTarget.New ? await this.nextOpened(timeoutMs) : this.previous();
    if (to === TabTarget.New) {
      await page
        .waitForLoadState('domcontentloaded', { timeout: timeoutMs })
        .catch(() => undefined);
      this.stack.push(page);
    }
    await page.bringToFront().catch(() => undefined);
  }

  /** Stops listening; call when the run is over. */
  dispose(): void {
    this.first.context().off('page', this.onPage);
  }

  private async nextOpened(timeoutMs: number): Promise<Page> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const page = this.opened.shift();
      if (page && !page.isClosed()) return page;
      if (!page && Date.now() >= deadline) {
        throw new StepError(RunErrorKey.TabNotFound, 'No new tab was opened');
      }
      if (!page) await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    }
  }

  /** Leaves the current tab (it may already be closed) for the one below it. */
  private previous(): Page {
    if (this.stack.length < 2) {
      throw new StepError(RunErrorKey.TabNotFound, 'There is no previous tab');
    }
    this.stack.pop();
    while (this.stack.length > 1 && this.active.isClosed()) this.stack.pop();
    if (this.active.isClosed()) {
      throw new StepError(RunErrorKey.TabNotFound, 'The previous tab is closed');
    }
    return this.active;
  }
}
