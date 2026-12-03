import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: ['packages/*', 'apps/desktop'],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'lcov'],
      thresholds: { statements: 70, lines: 70, functions: 60, branches: 55 },
      include: ['packages/*/src/**/*.ts', 'apps/desktop/src/**/*.{ts,tsx}'],
      exclude: ['**/*.d.ts', '**/*.test.ts', '**/main.tsx', 'packages/engine/src/cli/**'],
    },
  },
});
