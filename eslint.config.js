// ============================================================================
// ESLint flat config — mp-events (TCMPP mini-program)
//
// Correctness rules are ERRORS; size/complexity rules are WARNINGS so a page
// under construction lints without drowning while lint-staged keeps new code
// clean. This MP starts at the baseline rather than being remediated into it.
// ============================================================================

import js from '@eslint/js';
import prettier from 'eslint-config-prettier';

/** Mini-program runtime globals (WeChat/TCMPP). */
const MP_GLOBALS = {
  wx: 'readonly',
  App: 'readonly',
  Page: 'readonly',
  Component: 'readonly',
  Behavior: 'readonly',
  getApp: 'readonly',
  getCurrentPages: 'readonly',
  requirePlugin: 'readonly',
  // Provided by the TCMPP webview runtime.
  URLSearchParams: 'readonly',
  module: 'writable',
  require: 'readonly',
  console: 'readonly',
  setTimeout: 'readonly',
  clearTimeout: 'readonly',
  setInterval: 'readonly',
  clearInterval: 'readonly',
  Promise: 'readonly',
  globalThis: 'readonly',
};

export default [
  {
    // `sdk/` is the vendored, obfuscated SDK bundle (a build artifact, not
    // source): it is installed by `npx @sonatel-os/maxit-mini-sdk update` and
    // never hand-edited, so it is not linted — the readable source and its
    // lint live in the SDK's own repo.
    ignores: [
      'node_modules/**',
      'sdk/**',
      'docs/**',
      'design/**',
      'coverage/**',
      'typings/**',
      'types/**',
    ],
  },
  js.configs.recommended,
  prettier,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: MP_GLOBALS,
    },
    rules: {
      // ── Correctness — errors ────────────────────────────────────────────
      // null: 'ignore' keeps the deliberate `x != null` (null-or-undefined)
      // idiom; everything else is strict.
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      curly: 'error',
      'no-var': 'error',
      'prefer-const': 'error',
      'no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' },
      ],
      'no-undef': 'error',
      'no-implicit-globals': 'error',
      // Requires Error(msg, {cause}) — ES2022, not guaranteed on older TCMPP
      // webviews. Off until the runtime floor is confirmed.
      'preserve-caught-error': 'off',

      // All logging goes through utils/logger.js (structured + cloud-shipped).
      'no-console': 'error',

      // ── Size / complexity — warnings ────────────────────────────────────
      'no-useless-assignment': 'warn',
      complexity: ['warn', 15],
      'max-lines-per-function': ['warn', { max: 80, skipBlankLines: true, skipComments: true }],
      'max-depth': ['warn', 4],
    },
  },
  {
    // The logger IS the console boundary — the one place it may be called.
    files: ['utils/logger.js'],
    rules: { 'no-console': 'off' },
  },
  {
    // Tests get the vitest + node globals and free rein on size.
    files: ['**/*.test.js', 'vitest.setup.js'],
    languageOptions: {
      globals: {
        ...MP_GLOBALS,
        Buffer: 'readonly',
        process: 'readonly',
        describe: 'readonly',
        it: 'readonly',
        test: 'readonly',
        expect: 'readonly',
        vi: 'readonly',
        beforeEach: 'readonly',
        afterEach: 'readonly',
      },
    },
    rules: {
      'max-lines-per-function': 'off',
      'no-console': 'off',
    },
  },
];
