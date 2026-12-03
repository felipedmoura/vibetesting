import type { Page } from 'playwright-core';
import { RunErrorKey } from '@vibetesting/contracts';
import { StepType, type Step } from '@vibetesting/workflow-schema';
import type { NetworkRecorder } from './network-recorder.ts';
import type { TabTracker } from './tab-tracker.ts';
import { runAssertion } from './assertion.ts';
import { resolveLocator, scopeOf, toPlaywrightLocator } from './locator-resolver.ts';
import { StepError, toStepError } from './step-error.ts';

export interface StepContext {
  page: Page;
  /** Root-relative `navigate` paths resolve against this URL's origin. */
  baseUrl: string;
  /** Value of an environment variable (secrets included); undefined when unset. */
  resolveVariable(name: string): Promise<string | undefined>;
  /** Upper bound for locating the target and for each browser action. */
  timeoutMs: number;
  /** Needed by `switchTab` steps; `runWorkflow` provides it. */
  tabs?: TabTracker;
  /** Needed by `noFailedRequests` assertions; `runWorkflow` provides it. */
  network?: NetworkRecorder;
}

export interface StepExecution {
  /** A fallback locator was needed: the preferred one no longer matched. */
  usedFallback: boolean;
}

function absoluteUrl(url: string, baseUrl: string): string {
  return url.startsWith('/') ? new URL(url, new URL(baseUrl).origin).href : url;
}

/** Runs one step. Throws a {@link StepError}; never leaks a raw Playwright error. */
export async function executeStep(step: Step, context: StepContext): Promise<StepExecution> {
  const { page, timeoutMs } = context;
  let usedFallback = false;

  const find = async (target: Parameters<typeof resolveLocator>[1]) => {
    const resolved = await resolveLocator(page, target, timeoutMs);
    usedFallback ||= resolved.usedFallback;
    return resolved.locator;
  };

  try {
    switch (step.type) {
      case StepType.Navigate:
        await page.goto(absoluteUrl(step.url, context.baseUrl), {
          waitUntil: 'domcontentloaded',
          timeout: timeoutMs,
        });
        break;

      case StepType.Click: {
        const target = await find(step.target);
        if (step.doubleClick) await target.dblclick({ button: step.button, timeout: timeoutMs });
        else await target.click({ button: step.button, timeout: timeoutMs });
        break;
      }

      case StepType.Fill: {
        const target = await find(step.target);
        let text: string;
        if (step.value.kind === 'text') {
          text = step.value.text;
        } else {
          const value = await context.resolveVariable(step.value.name);
          if (value === undefined) {
            throw new StepError(
              RunErrorKey.VariableMissing,
              `Variable ${step.value.name} is unset`,
            );
          }
          text = value;
        }
        await target.fill(text, { timeout: timeoutMs });
        break;
      }

      case StepType.Select: {
        const target = await find(step.target);
        await target.selectOption(
          step.option.by === 'value' ? { value: step.option.value } : { label: step.option.value },
          { timeout: timeoutMs },
        );
        break;
      }

      case StepType.Check:
        await (await find(step.target)).setChecked(step.checked, { timeout: timeoutMs });
        break;

      case StepType.Press:
        if (step.target) {
          await (await find(step.target)).press(step.key, { timeout: timeoutMs });
        } else {
          await page.keyboard.press(step.key);
        }
        break;

      case StepType.Hover:
        await (await find(step.target)).hover({ timeout: timeoutMs });
        break;

      case StepType.Upload:
        await (await find(step.target)).setInputFiles(step.files, { timeout: timeoutMs });
        break;

      case StepType.Drag: {
        const source = await find(step.source);
        const target = await find(step.target);
        await source.dragTo(target, { timeout: timeoutMs });
        break;
      }

      case StepType.SwitchTab:
        if (!context.tabs) throw new StepError(RunErrorKey.TabNotFound, 'Tabs are not tracked');
        await context.tabs.switchTo(step.to, timeoutMs);
        break;

      case StepType.Assert:
        await runAssertion(step.check, context);
        break;

      case StepType.WaitFor: {
        const { condition } = step;
        if (condition.kind === 'visible') {
          await find(condition.target);
        } else if (condition.kind === 'hidden') {
          // The element may already be gone, so there is nothing to resolve to one match.
          await toPlaywrightLocator(scopeOf(page, condition.target), condition.target)
            .first()
            .waitFor({ state: 'hidden', timeout: timeoutMs });
        } else if (condition.kind === 'url') {
          await page.waitForURL((url) => url.href.includes(condition.contains), {
            timeout: timeoutMs,
          });
        } else {
          await page.waitForTimeout(condition.ms);
        }
        break;
      }
    }
  } catch (error) {
    throw toStepError(error);
  }

  return { usedFallback };
}
