// ============================================================================
// AUTHENTICATION — the session with the backend, through the AUTH BROKER.
//
// NO client secret ships in the MP, and no broker request is written here:
// the SDK runs the whole handshake (`miniSDK.session()`, reached through
// `apis/native.js#openSession`) — a one-time code from the host (or from the
// sandbox broker in a dev build), exchanged for `{accessToken, expiresIn,
// baseUrl}`. The token AND the upstream API base are minted per APP_ID
// (utils/config.js), all registered broker-side.
//
// What stays here is the app's: keep the token, renew it before it expires,
// one flight at a time, and drop it when the gateway refuses it.
// `config.API_URL_OVERRIDE` beats the broker's baseUrl.
//
// ⚠ config.APP_ID is a placeholder until this app gets its own broker
// registration. Until then every live call fails here — loudly, which is
// the point: no silent fixture data.
// ============================================================================

import { httpClient } from './http.js';
import { openSession } from './native.js';
import { config } from '../config.js';
import { STORAGE_KEYS, AUTH_CONFIG } from '../constants/index.js';
import { createLogger } from '../logger.js';
import { setSessionMerchantCode } from '../payment/rail.js';

const log = createLogger('auth');

// In-memory token state — source of truth for expiry (not storage alone).
let _token = null;
let _expiry = 0;
let _pendingAuth = null;

/**
 * The gateway refused this token (401): forget it so the next call mints a
 * new one, instead of failing every call until the renewal. Only the token
 * that was refused is dropped — a newer one minted meanwhile by another call
 * stays.
 * @param {string|null} refused - the token the 401 answered
 * @returns {boolean} true when the cached token was dropped
 */
export function invalidateToken(refused) {
  if (!_token || (refused && refused !== _token)) {
    return false;
  }
  _token = null;
  _expiry = 0;
  return true;
}

/**
 * Authenticates and obtains an upstream API token.
 * Cached in memory and refreshed before expiry; every httpClient request
 * awaits this, so renewal is automatic.
 *
 * @returns {Promise<string>} Access token
 */
export async function auth() {
  if (_token && Date.now() < _expiry) {
    return _token;
  }

  // Deduplicate concurrent auth calls — one flight at a time.
  if (_pendingAuth) {
    return _pendingAuth;
  }

  _pendingAuth = _authenticate().finally(() => {
    _pendingAuth = null;
  });

  return _pendingAuth;
}

/**
 * The actual auth flow, called at most once at a time.
 * @private
 * @returns {Promise<string>}
 */
async function _authenticate() {
  log.debug('token expired or missing — opening a session');

  const session = await openSession();
  const { accessToken, baseUrl, expiresIn } = session;
  // A broker that says which Orange Money merchant this app pays into is
  // believed (utils/payment/rail.js); one that does not leaves the last
  // known code, then the generated config's.
  if (session.merchantCode) {
    setSessionMerchantCode(session.merchantCode);
  }

  // Upstream expiresIn minus a safety buffer, capped at RENEWAL_INTERVAL_MS.
  const upstreamMs = expiresIn ? expiresIn * 1000 - AUTH_CONFIG.EXPIRY_BUFFER_MS : Infinity;
  const expiry = Date.now() + Math.min(upstreamMs, AUTH_CONFIG.RENEWAL_INTERVAL_MS);

  _token = accessToken;
  _expiry = expiry;

  // Persist as a fallback; memory stays the source of truth.
  wx.setStorageSync(STORAGE_KEYS.TK_ACCESS, accessToken);
  wx.setStorageSync(STORAGE_KEYS.TK_EXP, expiry);
  wx.setStorageSync(STORAGE_KEYS.BASE_URL, baseUrl);

  httpClient.setToken(accessToken);
  httpClient.setBaseUrl(config.API_URL_OVERRIDE || baseUrl);

  log.debug('authenticated — token expires in', Math.round((expiry - Date.now()) / 1000), 's');

  return accessToken;
}

/**
 * Clears the cached token, forcing the next call to re-authenticate.
 * Used by tests and by an explicit identity change.
 */
export const resetAuth = () => {
  _token = null;
  _expiry = 0;
  _pendingAuth = null;
};
