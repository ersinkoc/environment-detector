import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // The `@/` import alias of tsconfig.json
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
    testTimeout: 10_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.d.ts',
        // Thin entry points: the bin wrapper and a re-export barrel.
        'src/cli/index.ts',
        'src/plugins/index.ts',
      ],
      reporter: ['text', 'lcov', 'html'],
      // Enforced by `npm run test:coverage`; the 1.1.0 jest thresholds, kept.
      thresholds: {
        branches: 98,
        functions: 99,
        lines: 99,
        statements: 99,
      },
    },
  },
});
