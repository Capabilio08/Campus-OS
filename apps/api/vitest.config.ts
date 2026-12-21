import { defineConfig } from 'vitest/config';

// Each suite boots an in-memory Postgres; under parallel load that can exceed the 10s default.
export default defineConfig({
  test: { hookTimeout: 90_000, testTimeout: 60_000 },
});
