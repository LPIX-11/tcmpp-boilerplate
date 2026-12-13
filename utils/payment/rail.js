// ============================================================================
// PAYMENT RAIL — the Orange Money merchant this build pays into.
//
// Three sources, first one wins: the auth BROKER (the `/auth/session` answer
// carries `merchantCode` next to the token, so the fleet record owns the
// code and a rotation needs no rebuild), then the generated `utils/config.js`
// (`MERCHANT_CODE`, per environment), then the baked
// `PAYMENT_CONFIG.MERCHANT_CODE` — which stays 0 so a build that lost both
// upstream sources refuses to debit rather than paying nobody.
//
// The session value is also kept in storage: a page can ask before the
// renewal has run, and the token itself is restored the same way.
// ============================================================================

import { config } from '../config.js';
import { PAYMENT_CONFIG, STORAGE_KEYS } from '../constants/index.js';

/** @type {string|null} the code the broker served in this process */
let _sessionCode = null;

/**
 * Remember the merchant code the broker served with the session.
 * @param {string|number|null|undefined} code - as answered by /auth/session
 * @returns {void}
 */
export const setSessionMerchantCode = (code) => {
  _sessionCode = code ? String(code) : null;
  if (_sessionCode) {
    wx.setStorageSync(STORAGE_KEYS.MERCHANT_CODE, _sessionCode);
  }
};

/**
 * The merchant code to pay into right now, as a string; '0' when no source
 * has one (the rail is then closed: refuse to charge, docs/17-money-path.md).
 * @returns {string}
 */
export const merchantCode = () => {
  const stored = _sessionCode || wx.getStorageSync(STORAGE_KEYS.MERCHANT_CODE) || null;
  const fromConfig = config && config.MERCHANT_CODE;
  const code = stored || fromConfig || PAYMENT_CONFIG.MERCHANT_CODE || 0;
  return String(code);
};

/**
 * Is this build talking to the PRODUCTION backend? An explicit address in
 * the generated config says so itself (`API_URL_OVERRIDE`, then
 * `GATEWAY_URL`); with neither, the SDK picks the broker — the sandbox when
 * `config.DEV` is on, production otherwise — and the broker decides which backend
 * the session reaches.
 * @returns {boolean}
 */
export const isProductionBackend = () => {
  const url = String((config && (config.API_URL_OVERRIDE || config.GATEWAY_URL)) || '');
  if (!url) {
    return !(config && config.DEV);
  }
  return /orange-sonatel\.com/i.test(url) && !/sandbox/i.test(url);
};

/**
 * May this build FAKE the host (identity, contacts, the debit)? Only with
 * `config.DEV` AND `config.SIMULATE` on — and NEVER against production: a simulated txnid
 * (`MP-DEV-…`) confirmed on a live backend is a sale the ledger counts and
 * nobody paid. On production the host pays for real whatever the flag says;
 * without a host (DevTools) the debit is refused and nothing is owed.
 * @returns {boolean}
 */
export const simulationAllowed = () =>
  Boolean(config && config.DEV && config.SIMULATE) && !isProductionBackend();

/**
 * Forget the session's code (tests, and a logout if one ever exists).
 * @returns {void}
 */
export const resetMerchantCode = () => {
  _sessionCode = null;
  wx.removeStorageSync(STORAGE_KEYS.MERCHANT_CODE);
};
