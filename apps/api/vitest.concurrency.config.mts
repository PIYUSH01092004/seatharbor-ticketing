import { defineConfig } from 'vitest/config';
import swc from 'unplugin-swc';

export default defineConfig({
  test: {
    globals: false,
    environment: 'node',
    include: ['test/concurrency/**/*.spec.ts'],
    fileParallelism: false,
    testTimeout: 90000,
    hookTimeout: 60000,
  },
  plugins: [
    swc.vite({
      module: { type: 'es6' },
    }),
  ],
});
