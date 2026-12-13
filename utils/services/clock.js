// ============================================================================
// SERVER CLOCK — the one clock the holder's pass and the gate's scanner share.
//
// The rolling QR is a function of the time, and two phones disagree about
// the time more often than one would hope. Every HTTP response carries the
// gateway's `Date` header; the offset between it and this phone's clock is
// kept here, persisted so a cold start without network still reads the
// last known offset. `serverNow()` is what every time-based MAC uses.
//
// The header has one-second resolution and arrives after the network
// latency, so the offset is good to a second or two — well inside the
// ±2 windows (30 s) the verifier tolerates.
// ============================================================================

import { storage } from '../storage.js';
import { STORAGE_KEYS } from '../constants/index.js';

/** @type {number} ms to ADD to Date.now() to get the server's time */
let offsetMs = 0;
let known = false;
/** How long a stated instant outranks the coarser Date header. */
const PRECISE_TTL_MS = 10 * 60 * 1000;
/** Local time until which the offset comes from a stated instant. */
let preciseUntil = 0;

/** Read the persisted offset once, lazily, so importing this is free. */
let loaded = false;
const load = () => {
  if (loaded) {
    return;
  }
  loaded = true;
  const stored = storage.get(STORAGE_KEYS.CLOCK_OFFSET, null);
  if (typeof stored === 'number' && isFinite(stored)) {
    offsetMs = stored;
    known = true;
  }
};

/**
 * Record a response's Date header.
 * @param {string|undefined} headerValue - RFC 7231 date (`Thu, 23 Oct 2026 19:47:02 GMT`)
 * @param {number} [localNowMs]
 * @returns {boolean} whether the header was readable
 */
export const noteServerDate = (headerValue, localNowMs = Date.now()) => {
  const t = Date.parse(String(headerValue || ''));
  if (!isFinite(t)) {
    return false;
  }
  load();
  const next = t - localNowMs;
  // The header is truncated to the second: ignore sub-second jitter so the
  // offset does not churn (and storage is not rewritten) on every call — and
  // while a stated instant is fresh, only a real jump (2 s) overrides it.
  const floor = localNowMs < preciseUntil ? 2000 : 1000;
  if (!known || Math.abs(next - offsetMs) >= floor) {
    offsetMs = next;
    storage.set(STORAGE_KEYS.CLOCK_OFFSET, offsetMs);
  }
  known = true;
  return true;
};

/**
 * Record an instant the server STATED (an ISO timestamp in a response body,
 * e.g. the QR contents' `serverTime`). Finer than the Date header, which is
 * cut to the second: a rotating QR is picked by the window the instant falls
 * in, and a clock up to a second behind picks the wrong one at each boundary.
 * @param {string|undefined} iso - UTC instant (a missing zone is read as UTC)
 * @param {number} [localNowMs] - when the response arrived
 * @returns {boolean} whether the instant was readable
 */
export const noteServerInstant = (iso, localNowMs = Date.now()) => {
  const text = String(iso || '')
    .trim()
    .replace(/(\.\d{3})\d+/, '$1');
  const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(text) ? text : `${text}Z`);
  if (!text || !isFinite(t)) {
    return false;
  }
  load();
  const next = t - localNowMs;
  // Persist only a real move: the value drifts by the network's latency.
  if (!known || Math.abs(next - offsetMs) >= 250) {
    storage.set(STORAGE_KEYS.CLOCK_OFFSET, next);
  }
  offsetMs = next;
  known = true;
  preciseUntil = localNowMs + PRECISE_TTL_MS;
  return true;
};

/**
 * The server's idea of now, in epoch ms.
 * @returns {number}
 */
export const serverNow = () => {
  load();
  return Date.now() + offsetMs;
};

/** @returns {number} the current offset (ms) */
export const clockOffsetMs = () => {
  load();
  return offsetMs;
};

/** @returns {boolean} has any server date ever been seen (this run or persisted) */
export const isServerClockKnown = () => {
  load();
  return known;
};

/** Test hook. */
export const resetServerClock = () => {
  preciseUntil = 0;
  offsetMs = 0;
  known = false;
  loaded = false;
  storage.remove(STORAGE_KEYS.CLOCK_OFFSET);
};

export default {
  noteServerDate,
  noteServerInstant,
  serverNow,
  clockOffsetMs,
  isServerClockKnown,
};
