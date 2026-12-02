import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'engine',
    environment: 'node',
    execArgv: ['--disable-warning=ExperimentalWarning'],
    include: ['test/**/*.test.ts'],
    // Process and browser tests start Node/tsx or Chromium cold; 5 s is too tight under load.
    testTimeout: 40_000,
  },
});
