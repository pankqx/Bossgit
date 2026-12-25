// Vitest runs the engine and content tests in Node (no browser needed).
// The BossGit engine runs on a memfs disk there, and the differential tests
// also call the real `git` binary.
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 120_000,
    // the differential scenarios mostly wait on the real git binary
    maxConcurrency: 8,
  },
})
