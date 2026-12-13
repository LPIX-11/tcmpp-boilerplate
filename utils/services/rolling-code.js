// ============================================================================
// ROLLING CODE — a QR that changes every few seconds, so a screenshot dies.
//
// When both ends of a scan are THIS mini-program (the holder's pass and the
// agent's scanner), the QR can carry more than the bare code without the
// server knowing: `<code>.<mac>`, where the MAC is a truncated HMAC-SHA256
// over the code and the current time window, keyed by a secret, a scope
// (the organisation, the merchant…) and the DAY. The scanner strips the
// suffix, checks it against its own clock, and posts the bare code to the
// server exactly as before.
//
// What falls out of the day being in the key: a pass produces no valid code
// before its day, and the scanner accepts none — « activation on the day »
// without the server knowing a window exists. The scanner tries today and
// yesterday, so a night that crosses midnight still scans.
//
// The window is never transmitted: the scanner tries its own window, and
// the neighbour only within a couple of seconds of the boundary. That keeps
// the payload at 42 characters — the vendored QR encoder's cap — and it means
// a screenshot is dead the moment the pass refreshes (a wider tolerance let
// one scan for 45 s in a stadium test).
//
// Threat model, honestly: the key ships in the bundle. It defeats the casual
// screenshot shared on WhatsApp, not someone who reverse-engineers the
// mini-program. A per-item secret bound to the buyer needs the backend; the
// mechanics here are the same, so swapping the key source is one function.
// Both clocks should come from the server (services/clock.js#serverNow).
// ============================================================================

import { hmacSha256Hex } from '../crypto/sha256.js';
import { parseApiDate, startOfDay } from '../formatters/date.js';

/**
 * The rolling code's parameters. Apps override per build (and may let a
 * backend rotate the key without a release).
 * @readonly
 */
export const ROLLING_CONFIG = Object.freeze({
  /** Rotated per release; a server-set key wins over it (see secretOf). */
  ROLLING_KEY: 'CHANGE-ME-PER-APP-AND-RELEASE',
  /** The MAC changes every window. */
  WINDOW_MS: 15 * 1000,
  /**
   * Only the CURRENT window is accepted; the neighbour window only within
   * this many ms of the boundary (the pass repaints a few ms after it, the
   * camera needs a second). A screenshot therefore dies at the next refresh.
   */
  BOUNDARY_GRACE_MS: 2500,
  /** How far back a MAC is recognised as STALE rather than unknown (windows). */
  STALE_LOOKBACK_WINDOWS: 240,
  /** The code activates at 00:00 on its day and holds this long after the end. */
  ACTIVATION_GRACE_MS: 2 * 60 * 60 * 1000,
  /** A masked code is revealed this long after a tap. */
  REVEAL_MS: 12 * 1000,
});

/** How a scanner reads a QR. */
export const QR_MODE = Object.freeze({
  ROLLING: 'rolling',
  STATIC: 'static',
});

/** What a scanned payload's MAC turned out to be. */
export const FRESHNESS = Object.freeze({
  /** A MAC for the current window (±grace): the pass is on a live phone. */
  FRESH: 'fresh',
  /** A MAC from an earlier window today: a screenshot, or a frozen screen. */
  STALE: 'stale',
  /** No MAC that this scope ever produced: forged, or another scope's. */
  BAD: 'bad',
  /** A bare code, no MAC: an older build of the pass, a PDF, a typed code. */
  STATIC: 'static',
});

const SEP = '.';
/** The vendored encoder's cap (version 3, ECC M, byte mode). */
const QR_MAX_CHARS = 42;
const MAC_MAX = 8;
const MAC_MIN = 4;
const MAC_RE = /^[0-9A-F]{4,8}$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DEFAULT_DURATION_MS = 3 * 60 * 60 * 1000;

/**
 * The MAC length that keeps `<code>.<mac>` inside the QR cap: 6 for a
 * 35-character code, never under 4.
 * @param {string} code
 * @returns {number}
 */
export const macLengthFor = (code) =>
  Math.max(MAC_MIN, Math.min(MAC_MAX, QR_MAX_CHARS - String(code || '').length - 1));

/**
 * The day salt: the LOCAL calendar day, `YYYY-MM-DD`. Both phones are in
 * the same country, so local is the shared clock here.
 * @param {Date} date
 * @returns {string}
 */
export const dayKeyOf = (date) => {
  const d = startOfDay(date);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/** @param {number} nowMs @param {Object} [cfg] @returns {number} the window index */
export const windowOf = (nowMs, cfg = ROLLING_CONFIG) => Math.floor(nowMs / cfg.WINDOW_MS);

/** @param {number} nowMs @param {Object} [cfg] @returns {number} ms until the window changes */
export const msToNextWindow = (nowMs, cfg = ROLLING_CONFIG) =>
  cfg.WINDOW_MS - (nowMs % cfg.WINDOW_MS);

/**
 * The secret the scanner runs on: a server-set key when one came with the
 * policy, else the bundled one.
 * @param {{qrKey?: string}|null|undefined} policy
 * @param {Object} [cfg]
 * @returns {string}
 */
export const secretOf = (policy, cfg = ROLLING_CONFIG) =>
  String((policy && policy.qrKey) || '').trim() || cfg.ROLLING_KEY;

/**
 * The MAC for one code in one window on one day.
 * @param {{code: string, window: number, secret: string, scope: number|string, day: string}} input
 * @returns {string} upper-case hex, `macLengthFor(code)` long
 */
export const macOf = ({ code, window, secret, scope, day }) =>
  hmacSha256Hex(`${secret}|${scope}|${day}`, `${code}|${window}`)
    .slice(0, macLengthFor(code))
    .toUpperCase();

/**
 * The activation window of a pass: from midnight on its day until a while
 * after its end (an end the server did not give is start + 3 h).
 * @param {string|Date} startDate
 * @param {string|Date} [endDate]
 * @param {Object} [cfg]
 * @returns {{from: number, to: number}|null} epoch ms, or null without a start
 */
export const activationWindowOf = (startDate, endDate, cfg = ROLLING_CONFIG) => {
  const start = parseApiDate(startDate);
  if (!start) {
    return null;
  }
  const end = parseApiDate(endDate) || new Date(start.getTime() + DEFAULT_DURATION_MS);
  return {
    from: startOfDay(start).getTime(),
    to: end.getTime() + cfg.ACTIVATION_GRACE_MS,
  };
};

/**
 * Is the pass inside its activation window?
 * @param {string|Date} startDate
 * @param {string|Date} [endDate]
 * @param {number} nowMs
 * @param {Object} [cfg]
 * @returns {'before'|'active'|'after'|'unknown'}
 */
export const activationStateOf = (startDate, endDate, nowMs, cfg = ROLLING_CONFIG) => {
  const w = activationWindowOf(startDate, endDate, cfg);
  if (!w) {
    return 'unknown';
  }
  if (nowMs < w.from) {
    return 'before';
  }
  return nowMs <= w.to ? 'active' : 'after';
};

/**
 * The QR payload for a live pass right now: `<code>.<mac>`, keyed by the
 * pass's day. '' when the pass has no date (a pass that cannot be dated
 * cannot be activated; the page then says so rather than showing a code the
 * scanner would refuse).
 * @param {{code: string, startDate: string|Date, secret: string, scope: number|string, nowMs: number, cfg?: Object}} input
 * @returns {string}
 */
export const rollingPayload = ({ code, startDate, secret, scope, nowMs, cfg = ROLLING_CONFIG }) => {
  const start = parseApiDate(startDate);
  if (!code || !start) {
    return '';
  }
  const mac = macOf({
    code,
    window: windowOf(nowMs, cfg),
    secret,
    scope,
    day: dayKeyOf(start),
  });
  return `${code}${SEP}${mac}`;
};

/**
 * Split a scanned text into the bare code and its MAC (if any). A text with
 * no `.`-suffix that looks like a MAC is a bare code.
 * @param {string} text
 * @returns {{code: string, mac: string}}
 */
export const parseScan = (text) => {
  const s = String(text || '').trim();
  const i = s.lastIndexOf(SEP);
  if (i <= 0) {
    return { code: s, mac: '' };
  }
  const mac = s.slice(i + 1).toUpperCase();
  if (!MAC_RE.test(mac)) {
    return { code: s, mac: '' };
  }
  return { code: s.slice(0, i), mac };
};

/**
 * The windows a scan may be FRESH in right now: the current one, plus the
 * previous one in the first moments after a boundary and the next one in
 * the last moments before it (clock skew of a second or two, the camera's
 * own latency). Never more.
 * @param {number} nowMs
 * @param {Object} [cfg]
 * @returns {number[]}
 */
export const freshWindowsAt = (nowMs, cfg = ROLLING_CONFIG) => {
  const w = windowOf(nowMs, cfg);
  const into = nowMs - w * cfg.WINDOW_MS;
  const out = [w];
  if (into < cfg.BOUNDARY_GRACE_MS) {
    out.push(w - 1);
  }
  if (cfg.WINDOW_MS - into < cfg.BOUNDARY_GRACE_MS) {
    out.push(w + 1);
  }
  return out;
};

/**
 * Judge a scanned MAC against this scanner's clock: fresh, stale, bad, or
 * absent. Tries today and yesterday (a night that crosses midnight): the
 * fresh windows first, then the stale look-back so a screenshot reads
 * « périmé » rather than « inconnu ».
 * @param {{code: string, mac: string}} scan - from `parseScan`
 * @param {{secret: string, scope: number|string, nowMs: number, days?: string[], cfg?: Object}} ctx
 * @returns {string} FRESHNESS value
 */
export const verifyScan = (scan, { secret, scope, nowMs, days, cfg = ROLLING_CONFIG }) => {
  const code = scan && scan.code;
  const mac = String((scan && scan.mac) || '').toUpperCase();
  if (!mac) {
    return FRESHNESS.STATIC;
  }
  const w = windowOf(nowMs, cfg);
  const candidates = days || [dayKeyOf(new Date(nowMs)), dayKeyOf(new Date(nowMs - MS_PER_DAY))];
  const fresh = freshWindowsAt(nowMs, cfg);
  const matches = (day, window) => macOf({ code, window, secret, scope, day }) === mac;
  for (const day of candidates) {
    for (const window of fresh) {
      if (matches(day, window)) {
        return FRESHNESS.FRESH;
      }
    }
  }
  for (const day of candidates) {
    for (let d = 1; d <= cfg.STALE_LOOKBACK_WINDOWS; d += 1) {
      if (fresh.indexOf(w - d) === -1 && matches(day, w - d)) {
        return FRESHNESS.STALE;
      }
    }
  }
  return FRESHNESS.BAD;
};

/**
 * Mask a code for the pass while it is live: the prefix and the last four
 * characters stay, so support can still tell items apart and the agent can
 * still ask for the rest.
 * @param {string} code
 * @returns {string}
 */
export const maskCode = (code) => {
  const s = String(code || '');
  const dash = s.indexOf('-');
  const head = dash > 0 && dash < 4 ? s.slice(0, dash + 1) : '';
  const tail = s.slice(-4);
  if (s.length <= head.length + tail.length + 2) {
    return s;
  }
  return `${head}••••${tail}`;
};

export default {
  ROLLING_CONFIG,
  QR_MODE,
  FRESHNESS,
  rollingPayload,
  parseScan,
  verifyScan,
  activationStateOf,
  activationWindowOf,
  msToNextWindow,
  secretOf,
  maskCode,
};
