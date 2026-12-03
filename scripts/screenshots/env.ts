// Must be the first import: Playwright reads the browsers folder when it is first loaded.
import { homedir } from 'node:os';
import { join } from 'node:path';

export const browsersPath =
  process.env.VIBETESTING_TEST_BROWSERS_PATH ?? join(homedir(), '.cache', 'ms-playwright');
process.env.PLAYWRIGHT_BROWSERS_PATH = browsersPath;
