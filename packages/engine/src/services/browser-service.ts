import { existsSync } from 'node:fs';
import type * as PlaywrightModule from 'playwright-core';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import {
  BrowserStatus,
  ErrorCode,
  RpcNotification,
  type BrowserSessionResource,
  type BrowserStateResource,
} from '@vibetesting/contracts';
import type { Database, Environment } from '@vibetesting/storage';
import type { Clock } from '../clock.ts';
import { EngineError } from '../errors.ts';
import type { EventBus } from '../events/event-bus.ts';
import type { Logger } from '../logger.ts';
import type { Notifier } from '../rpc/notifier.ts';
import { installChromium, readChromiumVersion } from '../browser/browser-installer.ts';
import { installNavigationGuard, isNavigationAllowed } from '../browser/navigation-guard.ts';
import type { EnvironmentService } from './environment-service.ts';

export interface BrowserServiceOptions {
  /** Directory holding downloaded browsers (PLAYWRIGHT_BROWSERS_PATH). */
  browsersPath: string;
  /** Headless is only meant for automated tests of the engine itself. */
  headless: boolean;
}

/**
 * Lets a feature (the recorder) prepare the fresh context before the first
 * navigation, e.g. install init scripts and bindings.
 */
export type SessionConfigurer = (context: BrowserContext, page: Page) => Promise<void>;

interface ActiveSession {
  browser: Browser;
  session: BrowserSessionResource;
}

type Playwright = typeof PlaywrightModule;

/**
 * Manages the single Chromium session of Phase 1: install, launch in a fresh
 * isolated context (never the user's profile), close. Later phases build the
 * recorder and runner on top of this lifecycle.
 */
export class BrowserService {
  private installing = false;
  private launching = false;
  private active: ActiveSession | null = null;
  private playwright: Playwright | null = null;
  private readonly browserVersion = readChromiumVersion();

  constructor(
    private readonly options: BrowserServiceOptions,
    private readonly database: Database,
    private readonly environmentService: EnvironmentService,
    private readonly events: EventBus,
    private readonly notifier: Notifier,
    private readonly logger: Logger,
    private readonly clock: Clock,
  ) {}

  /** The stored environment, or the launch-time copy if it was deleted meanwhile. */
  private currentEnvironment(fallback: Environment): Environment {
    try {
      return this.environmentService.get(fallback.id);
    } catch {
      return fallback;
    }
  }

  async state(): Promise<BrowserStateResource> {
    return {
      status: await this.currentStatus(),
      browserVersion: this.browserVersion,
      session: this.active?.session ?? null,
    };
  }

  async install(): Promise<BrowserStateResource> {
    this.assertIdle();
    this.installing = true;
    await this.publishState();
    try {
      await installChromium(this.options.browsersPath, (percent) =>
        this.notifier.notify(RpcNotification.BrowserInstallProgress, { percent }),
      );
      this.database.transaction(() =>
        this.events.dispatch({ type: 'BrowserInstalled', browserVersion: this.browserVersion }),
      );
    } catch (error) {
      this.logger.error('Chromium installation failed', { error });
      throw new EngineError(ErrorCode.BrowserInstallFailed, 'Chromium installation failed');
    } finally {
      this.installing = false;
      await this.publishState();
    }
    return this.state();
  }

  /** Opens a headed Chromium on the environment's base URL. */
  async launch(
    environmentId: string,
    configure?: SessionConfigurer,
    launchOptions: { headless?: boolean } = {},
  ): Promise<BrowserStateResource> {
    this.assertIdle();
    const environment = this.environmentService.get(environmentId);
    if (!(await this.isInstalled())) {
      throw new EngineError(ErrorCode.BrowserNotInstalled, 'Chromium is not installed');
    }

    this.launching = true;
    await this.publishState();
    let launched: Browser | undefined;
    try {
      const { chromium } = await this.loadPlaywright();
      const browser = await chromium.launch({
        // The engine-wide flag (tests) wins; otherwise a session is visible unless asked.
        headless: this.options.headless || (launchOptions.headless ?? false),
        channel: 'chromium',
      });
      launched = browser;
      const context = await browser.newContext({ viewport: null });
      await installNavigationGuard(
        context,
        // Read the environment on every navigation so edits apply to the open session.
        (host) => isNavigationAllowed(this.currentEnvironment(environment), host),
        (host) => {
          this.logger.warn('Blocked navigation outside allowed domains', { host });
          this.notifier.notify(RpcNotification.BrowserNavigationBlocked, {
            projectId: environment.projectId,
            environmentId: environment.id,
            environmentName: this.currentEnvironment(environment).name,
            host,
          });
        },
      );
      const page = await context.newPage();
      await configure?.(context, page);
      const session: BrowserSessionResource = {
        projectId: environment.projectId,
        environmentId: environment.id,
        startUrl: environment.baseUrl,
        startedAt: this.clock.now(),
      };
      this.active = { browser, session };
      browser.on('disconnected', () => void this.handleDisconnected(browser));
      // Closing the last window ends the session instead of leaving a hidden browser.
      context.on('close', () => void browser.close());
      page.on('close', () => {
        if (context.pages().length === 0) void browser.close();
      });

      this.database.transaction(() => this.events.dispatch({ type: 'BrowserLaunched', session }));

      try {
        await page.goto(environment.baseUrl, { waitUntil: 'domcontentloaded' });
      } catch (error) {
        // The window stays open showing the browser's own error page.
        this.logger.warn('Initial navigation failed', { error, url: environment.baseUrl });
      }
    } catch (error) {
      if (!this.active) {
        await launched?.close().catch(() => undefined);
        this.logger.error('Browser launch failed', { error });
        throw new EngineError(ErrorCode.BrowserLaunchFailed, 'Browser launch failed');
      }
      throw error;
    } finally {
      this.launching = false;
      await this.publishState();
    }
    return this.state();
  }

  async close(): Promise<BrowserStateResource> {
    if (!this.active) {
      throw new EngineError(ErrorCode.BrowserNotRunning, 'No browser session is running');
    }
    const { browser } = this.active;
    await browser.close();
    await this.handleDisconnected(browser);
    return this.state();
  }

  /** Called on engine exit: never leave an orphan browser process behind. */
  async shutdown(): Promise<void> {
    if (this.active) {
      await this.active.browser.close().catch(() => undefined);
    }
  }

  private async handleDisconnected(browser: Browser): Promise<void> {
    if (this.active?.browser !== browser) return;
    const { session } = this.active;
    this.active = null;
    this.database.transaction(() => this.events.dispatch({ type: 'BrowserClosed', session }));
    await this.publishState();
  }

  private assertIdle(): void {
    if (this.installing || this.launching || this.active) {
      throw new EngineError(ErrorCode.BrowserBusy, 'Browser is busy');
    }
  }

  private async currentStatus(): Promise<BrowserStatus> {
    if (this.installing) return BrowserStatus.Installing;
    if (this.launching) return BrowserStatus.Launching;
    if (this.active) return BrowserStatus.Running;
    return (await this.isInstalled()) ? BrowserStatus.Idle : BrowserStatus.NotInstalled;
  }

  private async isInstalled(): Promise<boolean> {
    const { chromium } = await this.loadPlaywright();
    return existsSync(chromium.executablePath());
  }

  private async publishState(): Promise<void> {
    this.notifier.notify(RpcNotification.BrowserStateChanged, await this.state());
  }

  /** Imported lazily so PLAYWRIGHT_BROWSERS_PATH is set before Playwright reads it. */
  private async loadPlaywright(): Promise<Playwright> {
    if (!this.playwright) {
      process.env.PLAYWRIGHT_BROWSERS_PATH = this.options.browsersPath;
      this.playwright = await import('playwright-core');
    }
    return this.playwright;
  }
}
