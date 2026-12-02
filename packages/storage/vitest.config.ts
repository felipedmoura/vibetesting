import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'storage',
    environment: 'node',
    execArgv: ['--disable-warning=ExperimentalWarning'],
    include: ['test/**/*.test.ts'],
  },
});
