// ============================================================================
// SCAN — the host camera, with its failures told apart.
//
// `miniSDK.scan()` (through `apis/native.js`) does the work (camera-only by default, the album retry
// flagged, every `wx.scanCode` failure as its own error code). This adapter
// turns those codes into the OUTCOMES the gate page branches on, and never
// rejects: an agent at a gate tapping a button that silently does nothing is
// the failure this exists to prevent, so each outcome says what to do next.
//
// The album is open ONLY when the gate runs static codes: a ticket screenshot
// sent to the agent is then a legitimate way to check a code. With rolling
// codes (2026-10-24) the scan is camera-only — a screenshot is exactly what
// the rolling code exists to refuse — and if the host refuses the camera-only
// variant outright, the SDK retries with the album allowed and says so
// (`albumAllowed`): the time check still refuses a stale picture.
//
// CHAINED SCANS (2026-11-21). Every scan opens the host's native camera
// screen and closes it again; a gate agent or a seller does that hundreds of
// times, and the phone's camera does not always keep up. Four rules, all
// here so that no page has to think about them:
//
//  1. ONE scanner at a time, app-wide. A second call while one is open
//     answers BUSY at once and opens nothing (two stacked camera screens is
//     how a result lands on the wrong screen).
//  2. A BREATH between two openings (`RELEASE_GAP_MS`): the next scanner is
//     opened only once the previous one has had time to give the camera
//     back. The call WAITS — it never fails for having been asked too soon.
//  3. A scanner that could not open is tried ONCE more after a pause
//     (`RETRY_AFTER_MS`): a camera still held by the last scan is one way
//     that happens, and the agent must not have to tap again for it.
//  4. A LOST ANSWER frees the screen. Some hosts close the scanner without
//     ever calling back; the page then waits forever on a scan that is over.
//     The page tells this module when it is hidden and shown again
//     (`scanLifecycle`): back on screen with a scan still unanswered after
//     `LOST_ANSWER_MS`, the scan is given up as CANCELLED and whatever the
//     host says about it later is ignored.
// ============================================================================

import { nativeService, ERROR_CODES } from '../apis/native.js';

/** What a scan attempt came to. */
export const SCAN_OUTCOME = Object.freeze({
  READ: 'read',
  CANCELLED: 'cancelled',
  DENIED: 'denied',
  FAILED: 'failed',
  /** Another scanner is already open: nothing was opened, nothing to show. */
  BUSY: 'busy',
});

/** The camera's breath between one scanner closing and the next opening (ms). */
export const RELEASE_GAP_MS = 400;
/** The pause before a scanner that could not open is tried once more (ms). */
export const RETRY_AFTER_MS = 700;
/**
 * How long after a scanner closed the page's hide / show may still be the
 * scanner's (ms): hosts deliver those events late, sometimes AFTER the scan's
 * own answer.
 */
export const SCANNER_SETTLE_MS = 1500;
/** Back on screen with no answer for this long: the scan is over (ms). */
export const LOST_ANSWER_MS = 2500;

/** A scanner is open (or about to be, or being retried). */
let busy = false;
/** The attempt on the wire: `{sawHide, watch, giveUp}`, or null. */
let open = null;
/** When the last scanner closed (ms), 0 = never. */
let closedAt = 0;

/** @param {number} ms @returns {Promise<void>} */
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The SDK's error code as a gate outcome.
 * @param {{code?: string}} [err]
 * @returns {string} SCAN_OUTCOME value
 */
export const outcomeOf = (err) => {
  const code = err && err.code;
  if (code === ERROR_CODES.CANCELLED) {
    return SCAN_OUTCOME.CANCELLED;
  }
  if (code === ERROR_CODES.DENIED) {
    return SCAN_OUTCOME.DENIED;
  }
  return SCAN_OUTCOME.FAILED;
};

/**
 * What a page tells this module about itself, from its `onHide` / `onShow`.
 * The host's scanner covers the page (hidden) and uncovers it (shown): a
 * page shown again while its scan has no answer is how a lost answer is seen.
 */
export const scanLifecycle = {
  /** The page was covered: by the scanner, if one is open. */
  pageHidden() {
    if (!open) {
      return;
    }
    open.sawHide = true;
    // Covered AGAIN (the host reopened a scanner): the scan is alive.
    clearTimeout(open.watch);
    open.watch = null;
  },

  /**
   * Is a hide or a show happening NOW the scanner's doing rather than the
   * user leaving? True while a scanner is open or about to be, and for a
   * moment after it closed. A page asks before it treats `onHide` as a
   * departure: the host covers the page with its camera screen at every
   * scan and may say so late — after the answer, when a verdict and its
   * countdown to the next scan are already up.
   * @returns {boolean}
   */
  scannerOwnsScreen() {
    return busy || open !== null || (closedAt > 0 && Date.now() - closedAt < SCANNER_SETTLE_MS);
  },

  /** The page is back: an open scan now owes its answer shortly. */
  pageShown() {
    // Only after a hide: a host that shows the page without ever having
    // covered it says nothing about the scanner.
    if (!open || !open.sawHide || open.watch) {
      return;
    }
    const mine = open;
    mine.watch = setTimeout(() => mine.giveUp(), LOST_ANSWER_MS);
  },
};

/**
 * One opening of the host scanner. Never rejects.
 * @param {boolean} cameraOnly
 * @returns {Promise<{outcome: string, code: string, errMsg: string, albumAllowed: boolean,
 *   retryable: boolean}>}
 */
const attempt = (cameraOnly) =>
  new Promise((resolve) => {
    const me = { sawHide: false, watch: null, done: false, giveUp: null };
    const finish = (result) => {
      if (me.done) {
        // The host answered a scan already given up: nobody is waiting.
        return;
      }
      me.done = true;
      clearTimeout(me.watch);
      if (open === me) {
        open = null;
      }
      closedAt = Date.now();
      resolve(result);
    };
    me.giveUp = () =>
      finish({
        outcome: SCAN_OUTCOME.CANCELLED,
        code: '',
        errMsg: 'scan answer lost',
        albumAllowed: false,
        retryable: false,
      });
    open = me;
    nativeService.scan({ cameraOnly }).then(
      ({ code, albumAllowed }) =>
        finish({
          outcome: SCAN_OUTCOME.READ,
          code,
          errMsg: '',
          albumAllowed: Boolean(albumAllowed),
          retryable: false,
        }),
      (err) =>
        finish({
          outcome: outcomeOf(err),
          code: '',
          errMsg: String((err && (err.hostMessage || err.message)) || ''),
          albumAllowed: false,
          // A runtime without a scanner will not grow one in a second.
          retryable:
            outcomeOf(err) === SCAN_OUTCOME.FAILED && (err && err.code) !== ERROR_CODES.UNAVAILABLE,
        })
    );
  });

/**
 * Open the host scanner once.
 * @param {{cameraOnly?: boolean}} [options] - `cameraOnly` (default true) refuses the album
 * @returns {Promise<{outcome: string, code: string, errMsg: string, albumAllowed: boolean}>}
 *   never rejects: a failure is an outcome, not an exception
 */
export const scanTicket = async ({ cameraOnly = true } = {}) => {
  if (busy) {
    return { outcome: SCAN_OUTCOME.BUSY, code: '', errMsg: '', albumAllowed: false };
  }
  busy = true;
  try {
    const sinceClose = Date.now() - closedAt;
    if (closedAt && sinceClose < RELEASE_GAP_MS) {
      await pause(RELEASE_GAP_MS - sinceClose);
    }
    let result = await attempt(cameraOnly !== false);
    if (result.retryable) {
      await pause(RETRY_AFTER_MS);
      result = await attempt(cameraOnly !== false);
    }
    const { outcome, code, errMsg, albumAllowed } = result;
    return { outcome, code, errMsg, albumAllowed };
  } finally {
    busy = false;
  }
};

/** Forget every scan (tests). */
export const resetScanState = () => {
  if (open) {
    clearTimeout(open.watch);
    open.done = true;
  }
  busy = false;
  open = null;
  closedAt = 0;
};

export default { scanTicket, scanLifecycle, outcomeOf, SCAN_OUTCOME };
