// Vitest runs the engine and content tests in Node (no browser needed).
// The BossGit engine runs on a memfs disk there, and the differential tests
// also call the real `git` binary.
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import courseMeta from './scripts/course-meta-plugin'

export default defineConfig({
  plugins: [react(), courseMeta()],
  define: { global: 'globalThis' },
  test: {
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    environment: 'node',
    testTimeout: 120_000,
    // the differential scenarios mostly wait on the real git binary
    maxConcurrency: 8,
  },
})
