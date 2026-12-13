// ============================================================================
// BRAND FONTS — loaded once, never blocking.
//
// Faces ship as base64 WOFF2 inside the package so the host needs no network
// and no download whitelist, and are declared `global` so every page and the
// custom tab bar see them. A refusal is logged and the system stack stands:
// a missing face is a weaker screen, never a broken one.
//
// Register your faces in BRAND_FONTS: `{ family, data }` where `data` is a
// `data:font/woff2;base64,…` string exported from `assets/fonts/<face>.js`.
// Never paste a font stream by hand — generate it (the TCMPP upload scanner
// once read a chance `AKC…` run in a base64 stream as a credential); keep
// the generator script with the font sources.
// ============================================================================

import { createLogger } from './logger.js';

const log = createLogger('fonts');

/**
 * The faces the app declares, in the order they are asked for. Empty by
 * default: the boilerplate renders on the system stack.
 * @type {ReadonlyArray<{family: string, data: string}>}
 */
export const BRAND_FONTS = Object.freeze([]);

/**
 * Ask the runtime for one face.
 * @param {Object} api - the wx global (injected for tests)
 * @param {{family: string, data: string}} font
 * @returns {Promise<{family: string, ok: boolean, errMsg: string}>} never rejects
 */
const loadOne = (api, font) =>
  new Promise((resolve) => {
    try {
      api.loadFontFace({
        family: font.family,
        global: true,
        source: `url("${font.data}")`,
        success: () => resolve({ family: font.family, ok: true, errMsg: '' }),
        fail: (err) =>
          resolve({ family: font.family, ok: false, errMsg: String((err && err.errMsg) || '') }),
      });
    } catch (err) {
      resolve({ family: font.family, ok: false, errMsg: String((err && err.message) || '') });
    }
  });

/**
 * Load the brand faces. Resolves with one line per face; a runtime without
 * `loadFontFace` (DevTools builds, node) answers an empty list.
 * @param {Object} [api] - defaults to the wx global
 * @param {ReadonlyArray<{family: string, data: string}>} [fonts] - defaults to BRAND_FONTS
 * @returns {Promise<Array<{family: string, ok: boolean, errMsg: string}>>}
 */
export const loadBrandFonts = async (
  api = typeof wx !== 'undefined' ? wx : null,
  fonts = BRAND_FONTS
) => {
  if (!api || typeof api.loadFontFace !== 'function' || !fonts.length) {
    return [];
  }
  const results = await Promise.all(fonts.map((font) => loadOne(api, font)));
  results
    .filter((r) => !r.ok)
    .forEach((r) => log.warn('font refused, system stack stands:', r.family, r.errMsg));
  return results;
};

export default { BRAND_FONTS, loadBrandFonts };
