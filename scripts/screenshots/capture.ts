// Captures the screenshots and GIF frames of the real desktop UI, one set per interface language.
//
//   cd packages/engine && node --import tsx ../../scripts/screenshots/capture.ts [en pt es fr]
import './env.ts';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '../../packages/engine/node_modules/playwright-core/index.mjs';
import { RpcMethod } from '../../packages/contracts/src/index.ts';
import type { DemoLocale } from '../../examples/demo/fixture.ts';
import { browsersPath } from './env.ts';
import { startHarness, startUi, uiPort } from './harness.ts';
import { seedScenario, waitForRuns } from './scenario.ts';

const root = join(import.meta.dirname, '..', '..');
const out = join(import.meta.dirname, '.out');
const requested = process.argv.slice(2);
const locales = (requested.length ? requested : ['en', 'pt', 'es', 'fr']) as DemoLocale[];

type Messages = { [key: string]: string | Messages };
function translator(locale: string): (key: string) => string {
  const messages = JSON.parse(
    readFileSync(join(root, 'apps', 'desktop', 'src', 'i18n', 'locales', `${locale}.json`), 'utf8'),
  ) as Messages;
  return (key) => {
    let value: string | Messages | undefined = messages;
    for (const part of key.split('.')) value = typeof value === 'object' ? value[part] : undefined;
    if (typeof value !== 'string') throw new Error(`Missing ${key} in ${locale}`);
    return value;
  };
}

const settle = (page: Page, ms = 700) => page.waitForTimeout(ms);

async function main() {
  const ui = await startUi();
  try {
    for (const locale of locales) await captureLocale(locale);
  } finally {
    ui.kill();
  }
}

async function captureLocale(locale: DemoLocale) {
  const t = translator(locale);
  const dir = join(out, locale);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'frames'), { recursive: true });
  const h = await startHarness({ browsersPath, demoLang: locale });
  try {
    const scenario = await seedScenario(h, locale);
    const { page } = h;
    const shot = async (name: string) => page.screenshot({ path: join(dir, `${name}.png`) });
    const section = async (shortcut: string) => {
      await page.keyboard.press(`Control+${shortcut}`);
      await settle(page);
    };
    const openWorkflow = async (name: string) => {
      await page
        .getByRole('button', { name: new RegExp(`^${name}\\b`) })
        .last()
        .click();
      await settle(page, 900);
    };
    const tab = async (name: 'steps' | 'data' | 'runs') => {
      await page.getByRole('tab', { name: t(`workflows.tabs.${name}`) }).click();
      await settle(page, 900);
    };

    await page.goto(`http://localhost:${uiPort}/`);
    await settle(page, 1500);
    await shot('dashboard');

    await section('2');
    await shot('projects');

    await section('3');
    await openWorkflow(scenario.names.signUp);
    await shot('workflow');
    await tab('data');
    await shot('dataset');
    await tab('runs');
    await shot('runs');

    // The failing checkout, with the screenshot of the step that failed.
    await openWorkflow(scenario.names.checkout);
    await tab('runs');
    await page
      .locator('main')
      .getByRole('button')
      .filter({ hasText: /\d/ })
      .last()
      .click()
      .catch(() => undefined);
    await settle(page, 1200);
    await page.mouse.move(900, 600);
    await page.mouse.wheel(0, 820);
    await settle(page, 600);
    await page.getByRole('button', { name: t('runs.showScreenshot') }).click();
    await settle(page, 1200);
    await page.mouse.wheel(0, 260);
    await settle(page, 500);
    await shot('failed-run');

    await section(',');
    await shot('settings');

    // GIF: open a workflow and run it, frame by frame.
    await section('3');
    const frames: { file: string; delay: number }[] = [];
    let index = 0;
    const frame = async (delay: number) => {
      const file = join(dir, 'frames', `${String(index++).padStart(3, '0')}.png`);
      await page.screenshot({ path: file });
      frames.push({ file, delay });
    };
    await settle(page, 400);
    await frame(900);
    await openWorkflow(scenario.names.signUp);
    await frame(1100);
    await tab('steps');
    const before = (
      await h.call<unknown[]>(RpcMethod.RunsList, { workflowId: scenario.workflows.signUp })
    ).length;
    await page.getByRole('button', { name: t('runs.start'), exact: true }).click();
    for (let i = 0; i < 40; i++) {
      await frame(220);
      const runs = await h.call<{ finishedAt: string | null }[]>(RpcMethod.RunsList, {
        workflowId: scenario.workflows.signUp,
      });
      if (runs.length > before && runs.every((run) => run.finishedAt)) break;
    }
    await waitForRuns(h, scenario.workflows.signUp, before + 1);
    await settle(page, 700);
    await frame(300);
    await frame(2200);
    writeFileSync(
      join(dir, 'frames', 'frames.json'),
      JSON.stringify(frames.map((f) => ({ ...f, file: f.file.split(/[\\/]/).pop() }))),
    );
    console.log(`${locale}: ${frames.length} frames`);
  } finally {
    await h.close();
  }
}

await main();
