import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { installChromium } from '../browser/browser-installer.ts';

/**
 * Developer helper: downloads the Chromium used by the browser integration tests.
 * Same location the tests read (override with VIBETESTING_TEST_BROWSERS_PATH).
 */
const browsersPath =
  process.env.VIBETESTING_TEST_BROWSERS_PATH ?? join(homedir(), '.cache', 'ms-playwright');

mkdirSync(browsersPath, { recursive: true });
console.log(`Installing Chromium into ${browsersPath}`);

let lastReported = -1;
await installChromium(browsersPath, (percent) => {
  if (percent !== null && percent >= lastReported + 10) {
    lastReported = percent;
    console.log(`  ${percent}%`);
  }
});
console.log('Chromium installed.');
