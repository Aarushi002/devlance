import { defineConfig } from 'vitest/config';

// Unit tests run without the React Router build plugin; end-to-end tests use Playwright.
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
  resolve: { conditions: ['development'] },
});
