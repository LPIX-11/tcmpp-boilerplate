// ============================================================================
// FEATURE FLAGS
// Reads the mini-program's flag blob from the miniprogram-flags service.
//
// THE ONE RULE: this file must never be able to break the app. Every failure
// mode — service down, timeout, garbage payload, first launch with no cache —
// resolves to "every feature ON, no maintenance", which is exactly how the app
// behaved before flags existed. A flag service that can darken the app is
// worse than no flag service.
//
// Reads are synchronous and answer from memory. Freshness comes from four
// triggers, none of which the launch path waits on:
//   - a forced fetch at launch (short timeout, fire-and-forget),
//   - a fetch on every foreground event, floored at MIN_REFRESH_MS,
//   - a timer honouring the blob's own `ttl` while the app is in the
//     foreground (startAutoRefresh / stopAutoRefresh from app.js),
//   - a forced fetch by whoever is about to move money (`refresh({ force:
//     true })` right before a payment — the one caller that waits).
// Whoever is showing the flags subscribes with onChange() and is told the
// moment a new blob lands, so a page never renders a stale snapshot for a
// whole foreground cycle.
//
// OPT-IN: with no `config.FLAGS_URL` nothing is ever requested and every
// feature stays on — an app that has no flag registry pays nothing for this.
// ============================================================================

import { config } from '../config.js';
import { storage } from '../storage.js';
import { createLogger } from '../logger.js';
import { STORAGE_KEYS } from '../constants/index.js';

const log = createLogger('Flags');

/** Ceiling on the launch-time request. Nothing waits on it, but a socket
 *  left hanging on a dead host is still worth reaping quickly. */
export const LAUNCH_TIMEOUT_MS = 1500;

/** Ceiling on every other request (foreground, ttl, a pre-payment check). Long
 *  enough for a cold 3G handshake; the gate is the only caller that waits. */
export const DEFAULT_TIMEOUT_MS = 6000;

/** Margin past the request timeout before the local ceiling answers for it. */
const CEILING_MARGIN_MS = 500;

/** Floor on how often a foreground event may re-hit the service. */
const MIN_REFRESH_MS = 30000;

/** Refresh period when the blob carries no `ttl` (seconds). */
const DEFAULT_TTL_S = 300;

/** @type {Object|null} Last known good blob. Null until hydrated or fetched. */
let blob = null;

/**
 * @type {string} Validator replayed as If-None-Match. The service's own ETag
 * header when it sent one (verbatim, quotes included), else the body's
 * `etag` field in weak form.
 */
let validator = '';

/** @type {number} Timestamp of the last fetch attempt (0 = retry now). */
let lastFetchAt = 0;

/** @type {Promise<boolean>|null} In-flight fetch, shared by concurrent callers. */
let inflight = null;

/** @type {ReturnType<typeof setTimeout>|null} ttl timer, foreground only. */
let ttlTimer = null;

/** @type {boolean} Whether the ttl timer may be (re)armed. */
let autoRefresh = false;

/** @type {Set<Function>} Called with snapshot() whenever the blob changes. */
const listeners = new Set();

/**
 * Builds the If-None-Match validator from a response.
 * @param {Object} header - wx.request response headers
 * @param {Object} data - the blob
 * @returns {string}
 */
const validatorFrom = (header, data) => {
  const fromHeader = header?.ETag || header?.etag || header?.Etag;
  if (typeof fromHeader === 'string' && fromHeader) {
    return fromHeader;
  }
  return typeof data?.etag === 'string' && data.etag ? `W/"${data.etag}"` : '';
};

/**
 * Reads the cached blob out of storage. Synchronous and safe to call at
 * import time — `storage.get` swallows its own failures.
 * @returns {void}
 */
const hydrate = () => {
  const cached = storage.get(STORAGE_KEYS.FEATURE_FLAGS, null);
  if (cached && typeof cached === 'object' && cached.features) {
    blob = cached;
    validator = validatorFrom(null, cached);
  }
};

hydrate();

/**
 * Whether a payload is shaped like a flag blob. A 200 carrying an error page
 * (captive portal, proxy notice) must be treated as unreachable, not as
 * "every feature is missing" — the latter would be indistinguishable from a
 * deliberate all-off.
 * @param {*} data - Parsed response body
 * @returns {boolean}
 */
const isBlob = (data) =>
  Boolean(data) &&
  typeof data === 'object' &&
  typeof data.features === 'object' &&
  data.features !== null;

/**
 * Is this feature on?
 *
 * Unknown key → true. A client asking about a key the server never heard of
 * is a newer client than the registry; letting it run is the safe direction.
 *
 * @param {string} key - Registry flag key, e.g. "checkout.pay"
 * @returns {boolean}
 */
export const isOn = (key) => {
  if (!blob || !blob.features) {
    return true;
  }
  const feature = blob.features[key];
  if (!feature) {
    return true;
  }
  return feature.enabled !== false;
};

/**
 * What the client should do when this feature is off.
 * @param {string} key - Registry flag key
 * @returns {'hide'|'disable'|'redirect'} Defaults to 'hide' when unknown.
 */
export const offBehaviour = (key) => blob?.features?.[key]?.offBehaviour || 'hide';

/**
 * The message to show for a feature whose off-behaviour is 'disable'.
 * @param {string} key - Registry flag key
 * @returns {string} Empty when the registry declares none.
 */
export const offMessage = (key) => blob?.features?.[key]?.offMessage || '';

/**
 * Current maintenance state. Always resolves to "not in maintenance" when
 * nothing is known — the app stays reachable.
 * @returns {{active: boolean, title: string, message: string}}
 */
export const getMaintenance = () => {
  const maintenance = blob?.maintenance;
  if (!maintenance || maintenance.active !== true) {
    return { active: false, title: '', message: '' };
  }
  return {
    active: true,
    title: maintenance.title || '',
    message: maintenance.message || '',
  };
};

/**
 * A plain {key: boolean} map plus maintenance, for injection into page data.
 * WXML cannot call functions, so the behaviour hands it this instead.
 * @returns {{flags: Object<string, boolean>, maintenance: Object}}
 */
export const snapshot = () => {
  /** @type {Object<string, boolean>} */
  const flags = {};
  const features = blob?.features || {};
  Object.keys(features).forEach((key) => {
    flags[key] = features[key].enabled !== false;
  });
  return { flags, maintenance: getMaintenance() };
};

/**
 * Subscribes to blob changes. The listener receives the new snapshot() the
 * moment a fetch lands a different blob — not on 304, not on failure.
 * @param {(snapshot: {flags: Object, maintenance: Object}) => void} listener
 * @returns {() => void} unsubscribe
 */
export const onChange = (listener) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/**
 * Tells every subscriber the blob changed. A throwing listener never stops
 * the others or the fetch that called us.
 * @returns {void}
 */
const notify = () => {
  const current = snapshot();
  listeners.forEach((listener) => {
    try {
      listener(current);
    } catch (error) {
      log.warn('listener threw', error?.message);
    }
  });
};

/**
 * Arms the ttl timer for the next refresh, when auto-refresh is on. The
 * period is the blob's own ttl (floored at MIN_REFRESH_MS) so an operator
 * shortening it on the service shortens the kill-switch latency here.
 * @returns {void}
 */
const scheduleTtlRefresh = () => {
  clearTtlTimer();
  if (!autoRefresh) {
    return;
  }
  const ttlSeconds = Number(blob?.ttl) > 0 ? Number(blob.ttl) : DEFAULT_TTL_S;
  const delay = Math.max(ttlSeconds * 1000, MIN_REFRESH_MS);
  ttlTimer = setTimeout(() => {
    ttlTimer = null;
    refresh({ force: true });
  }, delay);
};

/** @returns {void} */
const clearTtlTimer = () => {
  if (ttlTimer) {
    clearTimeout(ttlTimer);
    ttlTimer = null;
  }
};

/**
 * Keeps the blob fresh on its own ttl while the app is in the foreground.
 * Call from app.onLaunch / app.onShow; pair with stopAutoRefresh in onHide
 * so a backgrounded app does not keep polling.
 * @returns {void}
 */
export const startAutoRefresh = () => {
  autoRefresh = true;
  scheduleTtlRefresh();
};

/** Stops the ttl timer (app.onHide). @returns {void} */
export const stopAutoRefresh = () => {
  autoRefresh = false;
  clearTtlTimer();
};

/**
 * Applies one wx.request outcome to the in-memory state.
 * @param {{statusCode: number, data: *, header?: Object}} res
 * @returns {boolean} whether the blob changed
 */
const applyResponse = (res) => {
  // 304 — nothing an operator controls has changed. Keep the cache.
  if (res.statusCode === 304) {
    scheduleTtlRefresh();
    return false;
  }
  if (res.statusCode !== 200 || !isBlob(res.data)) {
    log.warn('unusable response, keeping last known good', res.statusCode);
    lastFetchAt = 0; // let the next foreground event retry at once
    return false;
  }
  blob = res.data;
  validator = validatorFrom(res.header, res.data);
  storage.set(STORAGE_KEYS.FEATURE_FLAGS, res.data);
  log.info('refreshed', res.data.etag);
  scheduleTtlRefresh();
  notify();
  return true;
};

/**
 * Fetches the blob. Never rejects, never throws — the caller is not expected
 * to have a failure path, because there is nothing useful to do about it.
 * Concurrent callers share one request; a throttled caller gets `false`.
 *
 * @param {Object} [options]
 * @param {boolean} [options.force=false] - Skip the MIN_REFRESH_MS floor.
 * @param {number} [options.timeout=DEFAULT_TIMEOUT_MS] - Request ceiling (ms).
 * @returns {Promise<boolean>} True when the in-memory blob changed.
 */
export const refresh = ({ force = false, timeout = DEFAULT_TIMEOUT_MS } = {}) => {
  if (inflight) {
    return inflight;
  }
  if (!config.FLAGS_URL || !config.APP_ID) {
    return Promise.resolve(false);
  }
  const now = Date.now();
  if (!force && now - lastFetchAt < MIN_REFRESH_MS) {
    return Promise.resolve(false);
  }
  lastFetchAt = now;

  inflight = new Promise((resolve) => {
    let settled = false;
    /** @type {ReturnType<typeof setTimeout>|null} */
    let ceiling = null;
    /**
     * @param {boolean} changed
     * @returns {void}
     */
    const done = (changed) => {
      if (!settled) {
        settled = true;
        clearTimeout(ceiling);
        resolve(changed);
      }
    };
    // A pre-payment check awaits this call. A host that never answers wx.request
    // must not leave a customer on a spinner in front of the pay button.
    ceiling = setTimeout(() => {
      lastFetchAt = 0;
      done(false);
    }, timeout + CEILING_MARGIN_MS);

    try {
      wx.request({
        // APP_ID is this build's registered app id, and that id is what
        // selects a realm on the service — a sandbox build physically cannot
        // read production's switches.
        url: `${config.FLAGS_URL}/${config.APP_ID}`,
        method: 'GET',
        timeout,
        header: validator ? { 'If-None-Match': validator } : {},
        success: (res) => done(applyResponse(res)),
        fail: (error) => {
          // Expected often enough to be noise at error level: no network, DNS
          // still resolving at cold start, service redeploying, timeout.
          log.warn('fetch failed, running on cache', error?.errMsg);
          lastFetchAt = 0; // retry on the very next foreground event
          done(false);
        },
      });
    } catch (error) {
      log.warn('request threw', error?.message);
      lastFetchAt = 0;
      done(false);
    }
  }).finally(() => {
    inflight = null;
  });

  return inflight;
};

/**
 * Drops in-memory state. Tests only.
 * @returns {void}
 */
export const __reset = () => {
  blob = null;
  validator = '';
  lastFetchAt = 0;
  inflight = null;
  autoRefresh = false;
  clearTtlTimer();
  listeners.clear();
};

/**
 * Re-reads the cache. Tests only.
 * @returns {void}
 */
export const __hydrate = hydrate;
