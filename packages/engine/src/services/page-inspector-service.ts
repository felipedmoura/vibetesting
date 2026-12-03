import type { Page } from 'playwright-core';
import {
  ErrorCode,
  type PageBoxResource,
  type PageFieldResource,
  type PageFormResource,
  type PageInspectionResource,
  type PageListItemResource,
  type PageScreenshotResource,
} from '@vibetesting/contracts';
import type { LocatorCandidate } from '@vibetesting/workflow-schema';
import { toPlaywrightLocator } from '@vibetesting/execution';
import type { PageSnapshotRepository } from '@vibetesting/storage';
import type { Clock } from '../clock.ts';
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
/** How long a manual reading waits for the first control; a run waits less, since it has other steps to do. */
const FIELDS_APPEAR_TIMEOUT_MS = 8_000;
const FIELDS_APPEAR_DURING_RUN_MS = 1_500;
const MIN_SHOT_WIDTH = 320;
const MAX_SHOT_WIDTH = 1920;
const SETTLE_MS = 300;
const MAX_FALLBACKS = 5;
const VIEWPORT = { width: 1280, height: 800 };
/** Taller pages are cut here so the screenshot stays small. */
const MAX_SHOT_HEIGHT = 2400;
const SHOT_QUALITY = 70;

interface RawBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ExtractedPage {
  title: string;
  fields: (RawField & { box: RawBox })[];
  page: { width: number; height: number };
}

interface Shot {
  resource: PageScreenshotResource;
}

/**
 * Reads the form controls of a page so the user can attach variables to them.
 * It opens the page in a short-lived headless session of the environment
 * (same navigation rules, same one-session-at-a-time limit) and never reads
 * what is typed in the fields. The last reading of every page is kept (a run
 * refreshes it for each page it opens), so it can be shown without a browser.
 */
export class PageInspectorService {
  constructor(
    private readonly browser: BrowserService,
    private readonly environments: EnvironmentService,
    private readonly snapshots: PageSnapshotRepository,
    private readonly clock: Clock,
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
      await page.setViewportSize(VIEWPORT);
      const target = url.startsWith('/') ? new URL(url, environment.baseUrl).toString() : url;
      await page.goto(target, { waitUntil: 'domcontentloaded', timeout: PAGE_LOAD_TIMEOUT_MS });
      const inspection = await this.read(page, FIELDS_APPEAR_TIMEOUT_MS);
      this.save(environment.baseUrl, environmentId, url, inspection);
      return inspection;
    } catch (error) {
      if (error instanceof EngineError) throw error;
      this.logger.warn('Page inspection failed', { error, url });
      throw new EngineError(ErrorCode.PageInspectFailed, 'Page inspection failed');
    } finally {
      await this.browser.close().catch(() => undefined);
    }
  }

  /** Pages with a stored reading, newest first. */
  list(environmentId: string): PageListItemResource[] {
    this.environments.get(environmentId);
    return this.snapshots.listSummaries(environmentId);
  }

  /** The last reading kept for a page, or null when it was never read. */
  snapshot(environmentId: string, url: string): PageInspectionResource | null {
    const environment = this.environments.get(environmentId);
    const row = this.snapshots.find(environmentId, snapshotKey(environment.baseUrl, url));
    return row ? (JSON.parse(row.data) as PageInspectionResource) : null;
  }

  /**
   * Reads the page a run just opened and keeps it as that page's snapshot. Best
   * effort and quick: a failure here never affects the run.
   */
  async capture(environmentId: string, url: string, page: Page): Promise<void> {
    try {
      const environment = this.environments.get(environmentId);
      if (!/^https?:/.test(page.url())) return;
      const inspection = await this.read(page, FIELDS_APPEAR_DURING_RUN_MS);
      this.save(environment.baseUrl, environmentId, url, inspection);
    } catch (error) {
      this.logger.warn('Could not capture the page', { error, url });
    }
  }

  private save(
    baseUrl: string,
    environmentId: string,
    url: string,
    inspection: PageInspectionResource,
  ) {
    this.snapshots.save({
      environmentId,
      url: snapshotKey(baseUrl, url),
      data: JSON.stringify(inspection),
      capturedAt: inspection.capturedAt,
    });
  }

  /** Reads the fields and a picture of the page the browser currently shows. */
  private async read(page: Page, fieldsTimeoutMs: number): Promise<PageInspectionResource> {
    // Single-page apps draw their forms after load; wait for the first control, if any.
    await page
      .waitForSelector('input, select, textarea', { state: 'visible', timeout: fieldsTimeoutMs })
      .catch(() => undefined);
    await page.waitForTimeout(SETTLE_MS);

    const extracted = (await page.evaluate(extractFieldsScript)) as ExtractedPage;
    const shot = await this.takeScreenshot(page, extracted.page);
    return {
      url: page.url(),
      title: extracted.title,
      capturedAt: this.clock.now(),
      forms: await this.describe(page, extracted.fields, shot),
      screenshot: shot?.resource ?? null,
    };
  }

  /** A picture of the top of the page; failing to take it only costs the visual help. */
  private async takeScreenshot(
    page: Page,
    size: { width: number; height: number },
  ): Promise<Shot | undefined> {
    const width = Math.min(Math.max(Math.ceil(size.width), MIN_SHOT_WIDTH), MAX_SHOT_WIDTH);
    const height = Math.max(1, Math.min(Math.ceil(size.height), MAX_SHOT_HEIGHT));
    try {
      const buffer = await page.screenshot({
        type: 'jpeg',
        quality: SHOT_QUALITY,
        fullPage: true,
        clip: { x: 0, y: 0, width, height },
      });
      return {
        resource: { data: buffer.toString('base64'), width, height },
      };
    } catch (error) {
      this.logger.warn('Page screenshot failed', { error });
      return undefined;
    }
  }

  private async describe(
    page: Page,
    raws: ExtractedPage['fields'],
    shot: Shot | undefined,
  ): Promise<PageFormResource[]> {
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
          box: shot ? boxOnShot(raw.box, shot.resource) : null,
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

/** The control's rectangle as fractions of the screenshot; null when it is not in it. */
function boxOnShot(box: RawBox, shot: PageScreenshotResource): PageBoxResource | null {
  if (box.y >= shot.height || box.x >= shot.width) return null;
  const width = Math.min(box.width, shot.width - box.x);
  const height = Math.min(box.height, shot.height - box.y);
  return {
    x: box.x / shot.width,
    y: box.y / shot.height,
    width: width / shot.width,
    height: height / shot.height,
  };
}

/** The address a snapshot is filed under: absolute, without a fragment. */
function snapshotKey(baseUrl: string, url: string): string {
  try {
    const address = new URL(url, baseUrl);
    address.hash = '';
    return address.toString();
  } catch {
    return url;
  }
}
