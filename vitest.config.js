// ============================================================================
// Vitest — pure-JS testing of utils/ (node env; the MP runtime is stubbed in
// vitest.setup.js). Pages are tested manually in TCMPP DevTools — the WXML
// layer has no node harness.
// ============================================================================

import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: [
      // utils/config.js is gitignored: the suites run against vitest.env.js,
      // never against a developer's local copy (or its absence).
      {
        find: /^(?:\.\.?\/)+(?:utils\/)?config(?:\.js)?$/,
        replacement: resolve('vitest.env.js'),
      },
    ],
  },
  test: {
    environment: 'node',
    include: ['utils/**/*.test.js'],
    setupFiles: ['./vitest.setup.js'],
  },
});
