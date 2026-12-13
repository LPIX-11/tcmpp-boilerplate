// ============================================================================
// The host boundary: the app reaches the SDK through ONE file.
//
// `utils/apis/native.js` is the only module that calls `miniSDK`; a page, a
// component or a service that imports `sdk/` directly couples itself to the
// SDK's surface and to its version. The one exception is a pure helper that
// re-exports an SDK rule so there is a single copy of it in the fleet.
// ============================================================================

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = process.cwd();

/** The files allowed to import the vendored SDK. */
const ALLOWED = new Set([
  'utils/apis/native.js', // every host CALL
  'utils/helpers/msisdn.js', // re-exports the msisdn rule (pure)
]);

const SKIP_DIRS = new Set(['node_modules', 'sdk', '.git', 'coverage', 'design', 'docs']);

/** Every .js file of the app, tests left out. */
const sources = (dir, out = []) => {
  readdirSync(dir).forEach((name) => {
    if (SKIP_DIRS.has(name) || name.startsWith('.')) {
      return;
    }
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      sources(full, out);
    } else if (name.endsWith('.js') && !name.endsWith('.test.js')) {
      out.push(full);
    }
  });
  return out;
};

/** An import (or require) whose path ends in the vendored SDK. */
const SDK_IMPORT = /(?:from|require\()\s*['"][./]*(?:\.\.\/)*sdk(?:\/index(?:\.js)?)?['"]/;

describe('the SDK boundary', () => {
  it('only the host boundary (and the msisdn re-export) imports the SDK', () => {
    const offenders = sources(ROOT)
      .filter((file) => SDK_IMPORT.test(readFileSync(file, 'utf8')))
      .map((file) => relative(ROOT, file).split(sep).join('/'))
      .filter((file) => !ALLOWED.has(file));
    expect(offenders).toEqual([]);
  });

  it('installs the SDK as the published, obfuscated build', () => {
    const head = readFileSync(join(ROOT, 'sdk/index.js'), 'utf8').slice(0, 200);
    expect(head).toMatch(
      /@sonatel-os\/maxit-mini-sdk \d+\.\d+\.\d+ — generated, obfuscated bundle/
    );
    const version = readFileSync(join(ROOT, 'sdk/VERSION'), 'utf8').trim();
    expect(head).toContain(version);
  });
});
