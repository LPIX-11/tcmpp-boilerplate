// ============================================================================
// HOST IDENTITY — what to do, and what to say, when the host gives no user.
//
// 2026-11-10: on many devices the home showed « Ouvre l'application hôte »
// while the app WAS inside Max It — every `wx.invokeNativePlugin` came back
// `invokeNativePlugin:fail Unregistered event`, and the app swallowed the
// reason: nothing in the realtime log said which host, which version, which
// words. This module keeps the reason, paces the retries (the app used to
// ask again every 3 s for ever — ~1 refused call per second) and picks the
// records worth shipping. Pure: no wx, no Bus.
// ============================================================================

/** The first wait between two host attempts, ms. */
export const RETRY_BASE_MS = 3000;

/** The longest wait between two host attempts, ms. */
export const RETRY_MAX_MS = 30000;

/** Attempts whose miss is shipped to the realtime log (then every 100th). */
const REPORTED_ATTEMPTS = new Set([1, 2, 5, 10, 20, 50]);

/**
 * @typedef {Object} HostMiss
 * @property {string} code - the SDK's HostError code, or TIMEOUT / EMPTY
 * @property {string} hostMessage - the host's own words, '' when it said nothing
 */

/**
 * The reason a host attempt gave no user, as a flat record.
 * @param {*} err - what the SDK threw, or null when the attempt timed out
 * @returns {HostMiss}
 */
export const hostMissOf = (err) => {
  if (!err) {
    return { code: 'TIMEOUT', hostMessage: '' };
  }
  const code = String(err.code || 'HOST_ERROR');
  const hostMessage = String(
    err.hostMessage || (err.raw && (err.raw.errMsg || err.raw.message)) || err.message || ''
  ).slice(0, 200);
  return { code, hostMessage };
};

/**
 * Did the host ANSWER and refuse (as opposed to not answering at all)? A
 * refusal (« Unregistered event », « not support ») is the host's bridge in a
 * broken state (maxit-mini-sdk/HOST_CONTRACT.md, open question 7 — the
 * user sees a generic sentence, never the host's name); a silence is the
 * bridge not ready yet, and the next attempt may well succeed.
 * @param {HostMiss|null|undefined} miss
 * @returns {boolean}
 */
export const isHostRefusal = (miss) =>
  Boolean(
    miss &&
    miss.code !== 'TIMEOUT' &&
    miss.hostMessage &&
    !/timeout|timed out/i.test(miss.hostMessage)
  );

/**
 * The wait before attempt `n + 1`, doubling from the base to the cap.
 * @param {number} attempt - attempts made so far (≥ 1)
 * @param {number} [base]
 * @param {number} [max]
 * @returns {number}
 */
export const retryDelayMs = (attempt, base = RETRY_BASE_MS, max = RETRY_MAX_MS) =>
  Math.min(max, base * 2 ** Math.max(0, Math.min(10, attempt - 1)));

/**
 * Is this attempt's miss worth a realtime record? The first ones, then
 * sparsely: a device that never gets a user must not fill the log.
 * @param {number} attempt - attempts made so far (≥ 1)
 * @returns {boolean}
 */
export const shouldReport = (attempt) => REPORTED_ATTEMPTS.has(attempt) || attempt % 100 === 0;

/**
 * What identifies the host on this device, for the record: platform, OS,
 * device, the HOST APP's version and the runtime's. Unknown fields are ''.
 * @param {Object|null|undefined} sys - a `wx.getSystemInfoSync()` result
 * @returns {{platform: string, system: string, brand: string, model: string, hostVersion: string, sdkVersion: string}}
 */
export const hostInfoOf = (sys) => {
  const s = sys || {};
  const str = (v) => (v === undefined || v === null ? '' : String(v)).slice(0, 60);
  return {
    platform: str(s.platform),
    system: str(s.system),
    brand: str(s.brand),
    model: str(s.model),
    hostVersion: str(s.version || s.hostVersion || s.appVersion),
    sdkVersion: str(s.SDKVersion || s.sdkVersion),
  };
};

export default { hostMissOf, isHostRefusal, retryDelayMs, shouldReport, hostInfoOf };
