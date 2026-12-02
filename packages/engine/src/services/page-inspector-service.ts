import type { Page } from 'playwright-core';
import {
  ErrorCode,
  type PageFieldResource,
  type PageFormResource,
  type PageInspectionResource,
} from '@vibetesting/contracts';
import type { LocatorCandidate } from '@vibetesting/workflow-schema';
import { toPlaywrightLocator } from '@vibetesting/execution';
import { EngineError } from '../errors.ts';
import { extractFieldsScript } from '../inspector/extract-fields.ts';
import {
  kindOf,
  labelOf,
  locatorCandidates,
  makeUnique,
  suggestVariableName,
  type RawField,
} from '../inspector/field-locators.ts';
import type { Logger } from '../logger.ts';
import type { BrowserService } from './browser-service.ts';
import type { EnvironmentService } from './environment-service.ts';

const PAGE_LOAD_TIMEOUT_MS = 15_000;
const FIELDS_APPEAR_TIMEOUT_MS = 8_000;
const SETTLE_MS = 300;
const MAX_FALLBACKS = 5;

interface ExtractedPage {
  title: string;
  fields: RawField[];
}

/**
 * Reads the form controls of a page so the user can attach variables to them.
 * It opens the page in a short-lived headless session of the environment
 * (same navigation rules, same one-session-at-a-time limit) and never reads
 * what is typed in the fields.
 */
export class PageInspectorService {
  constructor(
    private readonly browser: BrowserService,
    private readonly environments: EnvironmentService,
    private readonly logger: Logger,
  ) {}

  async inspect(environmentId: string, url: string): Promise<PageInspectionResource> {
    const environment = this.environments.get(environmentId);
    let page: Page | undefined;
    await this.browser.launch(
      environmentId,
      (_context, launched) => {
        page = launched;
        return Promise.resolve();
      },
      { headless: true },
    );
    if (!page) throw new EngineError(ErrorCode.Internal, 'Browser page unavailable');

    try {
      const target = url.startsWith('/') ? new URL(url, environment.baseUrl).toString() : url;
      await page.goto(target, { waitUntil: 'domcontentloaded', timeout: PAGE_LOAD_TIMEOUT_MS });
      // Single-page apps draw their forms after load; wait for the first control, if any.
      await page
        .waitForSelector('input, select, textarea', {
          state: 'visible',
          timeout: FIELDS_APPEAR_TIMEOUT_MS,
        })
        .catch(() => undefined);
      await page.waitForTimeout(SETTLE_MS);

      const extracted = (await page.evaluate(extractFieldsScript)) as ExtractedPage;
      return {
        url: page.url(),
        title: extracted.title,
        forms: await this.describe(page, extracted.fields),
      };
    } catch (error) {
      if (error instanceof EngineError) throw error;
      this.logger.warn('Page inspection failed', { error, url });
      throw new EngineError(ErrorCode.PageInspectFailed, 'Page inspection failed');
    } finally {
      await this.browser.close().catch(() => undefined);
    }
  }

  private async describe(page: Page, raws: RawField[]): Promise<PageFormResource[]> {
    const names = makeUnique(raws.map(suggestVariableName));
    const described = await Promise.all(
      raws.map(async (raw, index): Promise<[number, PageFieldResource]> => [
        raw.formIndex,
        {
          kind: kindOf(raw),
          label: labelOf(raw),
          name: raw.name || null,
          placeholder: raw.placeholder || null,
          required: raw.required,
          options: raw.options,
          locator: await this.uniqueLocator(page, locatorCandidates(raw)),
          suggestedName: names[index] ?? 'FIELD',
        },
      ]),
    );

    const groups = new Map<number, PageFieldResource[]>();
    for (const [formIndex, field] of described) {
      groups.set(formIndex, [...(groups.get(formIndex) ?? []), field]);
    }
    return [...groups.entries()]
      .sort(([a], [b]) => a - b)
      .map(([formIndex, fields]) => ({ inForm: formIndex >= 0, fields }));
  }

  /** Keeps the candidates that match exactly one element: the best one plus its backups. */
  private async uniqueLocator(page: Page, candidates: LocatorCandidate[]) {
    const verified: LocatorCandidate[] = [];
    for (const candidate of candidates) {
      const matches = await toPlaywrightLocator(page, candidate)
        .count()
        .catch(() => 0);
      if (matches === 1) verified.push(candidate);
    }
    const [preferred, ...rest] = verified;
    return preferred ? { ...preferred, fallbacks: rest.slice(0, MAX_FALLBACKS) } : null;
  }
}
