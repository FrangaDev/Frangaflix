// @ts-check
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    maxWorkers: 4,
    testTimeout: 15000,
    projects: [
      {
        test: {
          name: 'client',
          include: ['tests/client/**/*.test.js'],
          environment: 'happy-dom',
          setupFiles: ['tests/fixtures/setup.js'],
          testTimeout: 15000,
        },
      },
      {
        test: {
          name: 'server',
          include: ['tests/server/**/*.test.js'],
          environment: 'node',
          setupFiles: ['tests/fixtures/setup.js'],
          testTimeout: 15000,
        },
      },
    ],
  },
});
