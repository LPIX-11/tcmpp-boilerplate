// ============================================================================
// DEEP LINK — where the host's link wants the customer.
//
//   https://<host>/miniapps/<appId>??page=detail&id=42
//
// READING the link is the SDK's job (`miniSDK.deeplink`, through
// `apis/native.js#readDeeplink`): both doors — the host's one-shot
// `getDeeplinkParams` and the launch options where TCMPP puts
// `MiniStartOptions.params` — every shape seen (`??`, the slash form, a glued
// id, JSON), lower-cased keys, and the one-shot across `onShow` repeats.
// What is left here is the app's VOCABULARY: which keys name a screen, and
// how.
//
// Two rules. The params are DATA, never identity nor price: a `msisdn` does
// not replace the host's user, a `montant` never prices anything — the
// catalogue does. And unknown keys are kept, published and logged as they
// came, so a new link shape is visible on the phone before anyone touches
// the code.
//
// Routing is the APP's: pass `routeForEntry` a routes table (see app.js).
// ============================================================================

import { maskParams } from '../apis/native.js';

/**
 * The keys the router understands, by meaning, lower-cased. Extend per app
 * (`event: ['event', 'eventid', 'evenement']`, …) by passing your own table
 * to `entryValue`.
 */
export const ENTRY_ALIASES = Object.freeze({
  id: ['id', 'identifiant', 'ref', 'reference', 'code'],
  page: ['page', 'tab', 'ecran', 'screen'],
  quantity: ['qty', 'quantity', 'nb', 'nombre', 'quantite'],
});

/**
 * The first alias present, by meaning.
 * @param {Object<string, string>} params
 * @param {string} meaning - a key of `aliases`
 * @param {Object<string, string[]>} [aliases=ENTRY_ALIASES]
 * @returns {string}
 */
export const entryValue = (params, meaning, aliases = ENTRY_ALIASES) => {
  const names = aliases[meaning] || [];
  for (let i = 0; i < names.length; i += 1) {
    const v = params && params[names[i]];
    if (v) {
      return v;
    }
  }
  return '';
};

/**
 * A count a link may ask for: an integer 1..max, else null.
 * @param {*} value
 * @param {number} [max=10]
 * @returns {number|null}
 */
export const quantityOf = (value, max = 10) => {
  const n = parseInt(String(value || ''), 10);
  return Number.isInteger(n) && n >= 1 && n <= max ? n : null;
};

/**
 * Where the link wants the customer, from a routes table the APP owns:
 *
 *   routeForEntry(params, {
 *     pages: { home: { method: 'switchTab', url: '/pages/index/index' } },
 *     detail: (id, params) => ({ method: 'navigateTo', url: `/pages/detail/index?id=${id}` }),
 *   })
 *
 * An `id` (any of its aliases) goes to `detail`; a named `page` goes to its
 * row in `pages`. Anything else — a key nobody knows — routes nowhere and
 * stays readable in the published params.
 *
 * @param {Object<string, string>} params - normalised entry params
 * @param {{pages?: Object<string, {method: string, url: string}>, detail?: Function, aliases?: Object}} [routes]
 * @returns {{method: 'navigateTo'|'switchTab'|'reLaunch', url: string}|null}
 */
export const routeForEntry = (params, routes = {}) => {
  const p = params || {};
  const aliases = routes.aliases || ENTRY_ALIASES;
  const id = entryValue(p, 'id', aliases);
  if (id && typeof routes.detail === 'function') {
    return routes.detail(id, p) || null;
  }
  const page = entryValue(p, 'page', aliases).toLowerCase();
  return (routes.pages && routes.pages[page]) || null;
};

/**
 * The params as a log may carry them: phone numbers masked, the rest as sent.
 * @param {Object<string, string>} params
 * @returns {Object<string, string>}
 */
export const maskedEntry = (params) => maskParams(params || {});

/** A toast reads at most this many characters. */
const DESCRIBE_MAX = 120;

/**
 * « msisdn=78•••••88 · page=detail · id=42 » — the QA line.
 * @param {Object<string, string>} params
 * @returns {string}
 */
export const describeEntry = (params) => {
  const masked = maskedEntry(params);
  const line = Object.keys(masked)
    .map((k) => `${k}=${String(masked[k]).slice(0, 24)}`)
    .join(' · ');
  return line.length > DESCRIBE_MAX ? `${line.slice(0, DESCRIBE_MAX - 1)}…` : line;
};

export default {
  ENTRY_ALIASES,
  entryValue,
  quantityOf,
  routeForEntry,
  maskedEntry,
  describeEntry,
};
