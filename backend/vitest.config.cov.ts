import { defineConfig } from 'vitest/config';

// Cobertura combinada (unitarias + e2e). Usa PostgreSQL embebido o TEST_DATABASE_URL.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    setupFiles: ['./test/setup-env.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/main.ts', 'src/**/*.spec.ts', 'src/**/*.module.ts', 'src/database/migrations/**'],
      reporter: ['text', 'lcov', 'json-summary'],
      thresholds: { branches: 70 },
    },
  },
});
