import type { BrowserContext, Frame, Page } from 'playwright-core';
import {
  ErrorCode,
  RecorderStatus,
  RecorderWarning,
  RpcNotification,
  type RecorderDraftResource,
  type RecorderStateResource,
} from '@vibetesting/contracts';
import { toPlaywrightLocator } from '@vibetesting/execution';
import type { Database } from '@vibetesting/storage';
import {
  MAX_FRAME_DEPTH,
  type Locator,
  type LocatorCandidate,
  type Step,
} from '@vibetesting/workflow-schema';
import { newId } from '../clock.ts';
import { EngineError } from '../errors.ts';
import type { EventBus } from '../events/event-bus.ts';
import type { Logger } from '../logger.ts';
import { BINDING_NAME, captureScript, markerSelector } from '../recorder/capture-script.ts';
import { captureEventSchema, type CaptureEvent } from '../recorder/capture-event.ts';
import { frameSelectorScript } from '../recorder/frame-selector.ts';
import type { Notifier } from '../rpc/notifier.ts';
import type { ArchiveService } from './archive-service.ts';
import type { BrowserService } from './browser-service.ts';
import type { StepShotStore } from './step-shot-store.ts';
import type { EnvironmentService } from './environment-service.ts';

/** Who called the binding (Playwright does not export this type). */
type BindingSource = Parameters<Parameters<BrowserContext['exposeBinding']>[1]>[0];

const MAX_STEPS = 500;
/** Tabs followed at once; a workflow with more open tabs is unusual and hard to replay. */
const MAX_TABS = 5;
/**
 * A tab opened by a click shows up a few milliseconds after the click's own event;
 * waiting this long keeps the "switch tab" step after the click that caused it.
 */
const NEW_TAB_SETTLE_MS = 150;
/** The page needs a moment to show what a step did before it is photographed. */
const SHOT_SETTLE_MS = 300;
const SHOT_QUALITY = 45;
const SHOT_TIMEOUT_MS = 3000;
const MAX_SHOTS = 150;
const MAX_FALLBACKS = 5;
/** A main-frame navigation this soon after a recorded action is its consequence, not a new step. */
const NAVIGATION_FOLLOWS_ACTION_MS = 2000;
/** Variable referenced by a recorded password field; the user binds its secret value later. */
const PASSWORD_VARIABLE = 'PASSWORD';

interface Recording {
  /** Names the folder of the step screenshots until the recording is saved. */
  id: string;
  environmentId: string;
  origin: string;
  /** The tab the user is acting in. */
  page: Page | null;
  /** Tabs opened during the recording, oldest first (the first one is the initial page). */
  tabs: Page[];
  steps: Step[];
  warnings: Set<RecorderWarning>;
  /** Navigations are ignored until the initial page load finished. */
  armed: boolean;
  lastActionAt: number;
  /** Steps with a screenshot on disk. */
  shotIds: Set<string>;
  /** Screenshots being taken; `stop` waits for them before closing the browser. */
  pendingShots: Set<Promise<void>>;
}

/**
 * Turns the user's actions in the managed browser into a draft list of steps.
 * Nothing is persisted here: `stop` hands the draft to the caller, which saves
 * it through `WorkflowService`.
 */
export class RecorderService {
  private status: RecorderStatus = RecorderStatus.Idle;
  private recording: Recording | null = null;
  /** Serializes event handling so steps keep the order the user acted in. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly database: Database,
    private readonly browser: BrowserService,
    private readonly environments: EnvironmentService,
    private readonly events: EventBus,
    private readonly notifier: Notifier,
    private readonly logger: Logger,
    private readonly shots: StepShotStore,
    private readonly archive: ArchiveService,
    private readonly now: () => number = Date.now,
  ) {
    events.on('BrowserClosed', () => {
      if (this.status === RecorderStatus.Recording) {
        this.status = RecorderStatus.Finished;
        this.publishState();
      }
    });
  }

  state(): RecorderStateResource {
    return {
      status: this.status,
      environmentId: this.recording?.environmentId ?? null,
      stepCount: this.recording?.steps.length ?? 0,
    };
  }

  async start(environmentId: string): Promise<RecorderStateResource> {
    if (this.status !== RecorderStatus.Idle) {
      throw new EngineError(ErrorCode.RecorderBusy, 'A recording is already in progress');
    }
    const environment = this.environments.get(environmentId);
    this.archive.assertRecordable(environment);
    const baseUrl = new URL(environment.baseUrl);
    this.shots.clearRecordings();
    const recording: Recording = {
      id: newId(),
      environmentId,
      origin: baseUrl.origin,
      page: null,
      tabs: [],
      steps: [],
      warnings: new Set(),
      armed: false,
      lastActionAt: 0,
      shotIds: new Set(),
      pendingShots: new Set(),
    };
    this.recording = recording;
    this.status = RecorderStatus.Recording;

    try {
      await this.browser.launch(environmentId, (context, page) =>
        this.configure(recording, context, page),
      );
    } catch (error) {
      this.reset();
      throw error;
    }

    this.push(recording, {
      id: newId(),
      type: 'navigate',
      enabled: true,
      url: `${baseUrl.pathname}${baseUrl.search}` || '/',
    });
    recording.armed = true;
    this.database.transaction(() =>
      this.events.dispatch({ type: 'RecordingStarted', environmentId }),
    );
    this.publishState();
    return this.state();
  }

  /** Ends the recording (closing the browser if still open) and returns the draft. */
  async stop(): Promise<RecorderDraftResource> {
    const recording = this.recording;
    if (this.status === RecorderStatus.Idle || !recording) {
      throw new EngineError(ErrorCode.RecorderNotRecording, 'No recording in progress');
    }
    recording.armed = false;
    if (this.status === RecorderStatus.Recording) {
      // Let the screenshots of the last steps finish while the page is still there.
      await Promise.allSettled([...recording.pendingShots]);
      await this.browser.close().catch(() => undefined);
    }
    await this.queue.catch(() => undefined);

    const kept = new Set(recording.steps.map(({ id }) => id));
    const draft: RecorderDraftResource = {
      recordingId: recording.id,
      environmentId: recording.environmentId,
      steps: recording.steps,
      warnings: [...recording.warnings],
      stepShots: [...recording.shotIds].filter((id) => kept.has(id)),
    };
    this.database.transaction(() =>
      this.events.dispatch({
        type: 'RecordingStopped',
        environmentId: recording.environmentId,
        stepCount: recording.steps.length,
      }),
    );
    this.reset();
    return draft;
  }

  /** Called by the engine on exit; the browser itself is closed by BrowserService. */
  private reset(): void {
    this.recording = null;
    this.status = RecorderStatus.Idle;
    this.publishState();
  }

  private async configure(
    recording: Recording,
    context: BrowserContext,
    page: Page,
  ): Promise<void> {
    recording.page = page;
    recording.tabs = [page];
    await context.exposeBinding(BINDING_NAME, (source: BindingSource, payload: unknown) => {
      const result = this.queue.then(() => this.handleCapture(recording, source, payload));
      this.queue = result.catch(() => undefined);
      return result.catch((error: unknown) => {
        this.logger.warn('Failed to record an event', { error });
      });
    });
    await context.addInitScript(captureScript);
    page.on('framenavigated', (frame) => {
      // Only the initial tab's navigations are steps; a tab the page opened is reached by switching.
      if (frame === page.mainFrame() && recording.page === page) {
        this.handleNavigation(recording, frame.url());
      }
    });
    context.on('page', (opened) => this.handleNewTab(recording, opened));
  }

  private handleNewTab(recording: Recording, tab: Page): void {
    if (!recording.armed || this.recording !== recording) return;
    tab.on('close', () => {
      this.queue = this.queue
        .then(() => this.handleTabClosed(recording, tab))
        .catch(() => undefined);
    });
    setTimeout(() => {
      this.queue = this.queue.then(() => this.switchToTab(recording, tab)).catch(() => undefined);
    }, NEW_TAB_SETTLE_MS);
  }

  private switchToTab(recording: Recording, tab: Page): void {
    if (!recording.armed || this.recording !== recording || tab.isClosed()) return;
    if (recording.tabs.length >= MAX_TABS) {
      this.warn(recording, RecorderWarning.PageNotSupported);
      return;
    }
    recording.tabs.push(tab);
    recording.page = tab;
    this.push(recording, { id: newId(), type: 'switchTab', enabled: true, to: 'new' });
  }

  private handleTabClosed(recording: Recording, tab: Page): void {
    const position = recording.tabs.indexOf(tab);
    if (position < 0) return;
    recording.tabs.splice(position, 1);
    if (!recording.armed || this.recording !== recording || recording.page !== tab) return;
    recording.page = recording.tabs.at(-1) ?? null;
    this.push(recording, { id: newId(), type: 'switchTab', enabled: true, to: 'previous' });
  }

  private handleNavigation(recording: Recording, url: string): void {
    if (!recording.armed || this.recording !== recording) return;
    if (this.now() - recording.lastActionAt < NAVIGATION_FOLLOWS_ACTION_MS) return;
    let target: URL;
    try {
      target = new URL(url);
    } catch {
      return;
    }
    // Error pages (`chrome-error://`, e.g. a blocked address) and `about:` pages are not part
    // of the application, and a workflow can only navigate to http(s) addresses.
    if (!isWebUrl(target)) return;
    const last = recording.steps.at(-1);
    const next =
      target.origin === recording.origin ? `${target.pathname}${target.search}${target.hash}` : url;
    if (last?.type === 'navigate' && last.url === next) return;
    this.push(recording, { id: newId(), type: 'navigate', enabled: true, url: next });
  }

  private async handleCapture(
    recording: Recording,
    source: BindingSource,
    payload: unknown,
  ): Promise<void> {
    if (!recording.armed || this.recording !== recording) return;

    if (source.page !== recording.page) {
      this.warn(recording, RecorderWarning.PageNotSupported);
      return;
    }
    // Actions on the browser's own error page must not become steps.
    if (!isWebUrl(source.frame.url())) return;
    const parsed = captureEventSchema.safeParse(payload);
    if (!parsed.success) {
      this.logger.warn('Ignored malformed capture event');
      return;
    }
    recording.lastActionAt = this.now();
    const event = parsed.data;

    if (event.kind === 'press') {
      this.push(recording, {
        id: newId(),
        type: 'press',
        enabled: true,
        key: event.key,
      });
      return;
    }

    const frames = await this.frameChain(source.frame);
    if (frames === null) {
      this.warn(recording, RecorderWarning.FrameNotSupported);
      return;
    }
    const verified = await this.verifiedLocator(source.frame, event);
    if (!verified) {
      this.warn(recording, RecorderWarning.LocatorNotFound);
      return;
    }
    const target: Locator = frames.length > 0 ? { ...verified, frames } : verified;
    this.addTargetedStep(recording, event, target);
  }

  private addTargetedStep(
    recording: Recording,
    event: Exclude<CaptureEvent, { kind: 'press' }>,
    target: Locator,
  ): void {
    const base = { id: newId(), enabled: true } as const;
    const last = recording.steps.at(-1);
    const sameTarget = (other: Step | undefined): boolean =>
      other !== undefined &&
      'target' in other &&
      other.target !== undefined &&
      other.target.strategy === target.strategy &&
      other.target.value === target.value &&
      other.target.name === target.name &&
      (other.target.frames ?? []).join('>') === (target.frames ?? []).join('>');

    switch (event.kind) {
      case 'click': {
        const step: Step = {
          ...base,
          type: 'click',
          target,
          button: 'left',
          doubleClick: event.doubleClick,
        };
        // A double click arrives after the single click it contains: merge them.
        if (event.doubleClick && last?.type === 'click' && sameTarget(last)) {
          this.replaceLast(recording, step);
        } else {
          this.push(recording, step);
        }
        return;
      }
      case 'fill': {
        if (event.isPassword) this.warn(recording, RecorderWarning.PasswordVariable);
        const step: Step = {
          ...base,
          type: 'fill',
          target,
          value: event.isPassword
            ? { kind: 'variable', name: PASSWORD_VARIABLE }
            : { kind: 'text', text: event.value },
        };
        // Retyping the same field replaces the previous value instead of stacking steps.
        if (last?.type === 'fill' && sameTarget(last)) {
          this.replaceLast(recording, step);
        } else {
          this.push(recording, step);
        }
        return;
      }
      case 'select':
        this.push(recording, {
          ...base,
          type: 'select',
          target,
          option:
            event.value === ''
              ? { by: 'label', value: event.label }
              : { by: 'value', value: event.value },
        });
        return;
      case 'check':
        this.push(recording, { ...base, type: 'check', target, checked: event.checked });
        return;
    }
  }

  /**
   * Keeps only candidates that match exactly one element, and that element is the
   * one the user touched (identified by the short-lived marker attribute). The
   * first survivor is the primary locator, the others become fallbacks.
   *
   * A click can navigate and destroy the document before this runs: then the
   * marker is gone and the uniqueness the page computed at event time is used.
   */
  private async verifiedLocator(
    frame: Frame,
    event: Exclude<CaptureEvent, { kind: 'press' }>,
  ): Promise<Locator | null> {
    let verified: LocatorCandidate[];
    try {
      const marked = frame.locator(markerSelector(event.token));
      if ((await marked.count()) === 0) {
        verified = this.pageVerified(event);
      } else {
        verified = [];
        for (const { locator } of event.candidates) {
          const found = toPlaywrightLocator(frame, locator);
          if ((await found.count()) === 1 && (await found.and(marked).count()) === 1) {
            verified.push(locator);
          }
        }
      }
    } catch (error) {
      this.logger.warn('Locator verification interrupted', { error });
      verified = this.pageVerified(event);
    }
    const [primary, ...rest] = verified;
    if (!primary) return null;
    return { ...primary, fallbacks: rest.slice(0, MAX_FALLBACKS) };
  }

  /**
   * Selectors of the iframes that lead from the page to `frame`, outermost first
   * (empty for the main frame). Null when it is nested deeper than a workflow can follow.
   */
  private async frameChain(frame: Frame): Promise<string[] | null> {
    const chain: string[] = [];
    for (let current = frame; current.parentFrame();) {
      if (chain.length >= MAX_FRAME_DEPTH) return null;
      try {
        const element = await current.frameElement();
        chain.unshift((await element.evaluate(describeFrame as never)) as string);
      } catch (error) {
        this.logger.warn('Could not describe an iframe', { error });
        return null;
      }
      const parent = current.parentFrame();
      if (!parent) break;
      current = parent;
    }
    return chain;
  }

  private pageVerified(event: Exclude<CaptureEvent, { kind: 'press' }>): LocatorCandidate[] {
    return event.candidates.filter(({ unique }) => unique).map(({ locator }) => locator);
  }

  private push(recording: Recording, step: Step): void {
    if (recording.steps.length >= MAX_STEPS) {
      this.warn(recording, RecorderWarning.StepLimitReached);
      return;
    }
    recording.steps.push(step);
    this.captureShot(recording, step.id);
    this.notifier.notify(RpcNotification.RecorderStepAdded, {
      index: recording.steps.length - 1,
      step,
    });
    this.publishState();
  }

  private replaceLast(recording: Recording, step: Step): void {
    const index = recording.steps.length - 1;
    recording.steps[index] = step;
    this.captureShot(recording, step.id);
    this.notifier.notify(RpcNotification.RecorderStepReplaced, { index, step });
  }

  /** Photographs the page shortly after a step; best effort, never fails the recording. */
  private captureShot(recording: Recording, stepId: string): void {
    const page = recording.page;
    if (!page || recording.shotIds.size >= MAX_SHOTS) return;
    const work = (async () => {
      try {
        await new Promise((resolve) => setTimeout(resolve, SHOT_SETTLE_MS));
        if (page.isClosed()) return;
        const image = await page.screenshot({
          type: 'jpeg',
          quality: SHOT_QUALITY,
          timeout: SHOT_TIMEOUT_MS,
        });
        if (this.shots.write('recordings', recording.id, stepId, image)) {
          recording.shotIds.add(stepId);
        }
      } catch (error) {
        // The page was navigating or closing: this step simply has no picture.
        this.logger.warn('Could not take a step screenshot', { error });
      }
    })();
    recording.pendingShots.add(work);
    void work.finally(() => recording.pendingShots.delete(work));
  }

  private warn(recording: Recording, warning: RecorderWarning): void {
    if (recording.warnings.has(warning)) return;
    recording.warnings.add(warning);
    this.notifier.notify(RpcNotification.RecorderWarning, { warning });
  }

  private publishState(): void {
    this.notifier.notify(RpcNotification.RecorderStateChanged, this.state());
  }
}

/**
 * `frameSelectorScript` as a real function: Playwright only passes the element to
 * functions, not to strings, and building it here keeps the bundler out of its body.
 */
const describeFrame = new Function('element', `return (${frameSelectorScript})(element)`) as (
  element: unknown,
) => string;

/** True for http(s) addresses; accepts a URL object or its text. */
function isWebUrl(url: URL | string): boolean {
  try {
    const { protocol } = typeof url === 'string' ? new URL(url) : url;
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}
