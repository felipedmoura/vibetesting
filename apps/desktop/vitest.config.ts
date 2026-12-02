import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'desktop',
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
  },
});
