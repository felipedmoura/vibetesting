import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'execution',
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
});
