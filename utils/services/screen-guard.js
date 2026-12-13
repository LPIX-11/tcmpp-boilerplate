// ============================================================================
// SCREEN GUARD — the pass must not survive as a picture.
//
// The rolling QR already makes a screenshot worthless within seconds at the
// gate; this keeps the picture from being TAKEN at all while a code shows,
// the way the bus pass does it. Pages call `guardScreen(this)` when a code is
// painted and `releaseScreen(this)` when it leaves; the guard is reference-
// counted so a second page showing a code cannot lift it for the first.
//
// Three capture routes, two masks — the masks are ONE SDK call
// (`nativeService.protectScreen`, i.e. `miniSDK.screen.protect`):
//   - Android: the runtime's `setVisualEffectOnCapture('hidden')` — FLAG_SECURE
//     under the hood, screenshots / recordings / switcher thumbnail all black.
//   - iOS: the host's `block_screen` plugin (a secure text-field canvas); the
//     runtime call masks nothing there. Host-wide, so it is LIFTED here too.
//   - From JS, on both: a black overlay (`screenGuard` in the page data) for
//     the whole of a screen recording and while the app is in the switcher —
//     both reported BEFORE the pixels are taken. A screenshot is reported
//     AFTER the frame on iOS, so the overlay there is a short black flash
//     that says « seen » and nothing more: no dialog, no text (user rule).
// ============================================================================

import { nativeService } from '../apis/native.js';
import { telemetry } from '../telemetry.js';

/** How long the overlay stays up after a screenshot is reported. */
export const GUARD_FLASH_MS = 900;

/** @type {Set<Object>} pages currently showing a code */
const guarded = new Set();

let installed = false;
let overlayUp = false;
/** @type {Function|null} */
let onCapture = null;
/** @type {Function|null} */
let onRecording = null;
/** @type {Function|null} */
let onHide = null;
/** @type {Function|null} */
let onShow = null;
/** @type {ReturnType<typeof setTimeout>|null} */
let flashTimer = null;
/** True while the host reports a screen recording. */
let recordingOn = false;

/** @returns {Object} the runtime, injectable for tests */
const api = () => (typeof wx !== 'undefined' ? wx : {});

/** @returns {boolean} */
const isIOS = () => {
  try {
    return api().getSystemInfoSync().platform === 'ios';
  } catch (_e) {
    return false;
  }
};

/** @returns {'ios'|'android'} */
const platform = () => (isIOS() ? 'ios' : 'android');

/**
 * Raise or drop the overlay on every guarded page.
 * @param {boolean} up
 */
const setOverlay = (up) => {
  if (overlayUp === up) {
    return;
  }
  overlayUp = up;
  guarded.forEach((page) => {
    try {
      page.setData({ screenGuard: up });
    } catch (_e) {
      // A page torn down mid-flight is not worth failing the guard for.
    }
  });
};

/**
 * The capture mask, whichever platform this is. The result only feeds telemetry.
 * @param {boolean} on
 */
const setMask = (on) => {
  nativeService
    .protectScreen(on)
    .then(({ platform: p, masked }) => {
      telemetry.info(
        'SECURITY',
        `Masque capture ${on ? 'posé' : 'levé'}: ${masked ? 'accepté' : 'refusé'}`,
        {
          platform: p,
        }
      );
    })
    .catch(() => {});
};

/** Screenshot reported: a black flash, logged. No dialog. */
const startCaptureListener = () => {
  const w = api();
  if (onCapture || typeof w.onUserCaptureScreen !== 'function') {
    return;
  }
  onCapture = () => {
    setOverlay(true);
    telemetry.warn('SECURITY', "Capture d'écran pendant un code", { platform: platform() });
    if (flashTimer) {
      clearTimeout(flashTimer);
    }
    flashTimer = setTimeout(() => {
      flashTimer = null;
      // A recording in progress keeps the overlay; only the flash lifts.
      if (!recordingOn) {
        setOverlay(false);
      }
    }, GUARD_FLASH_MS);
  };
  try {
    w.onUserCaptureScreen(onCapture);
  } catch (_e) {
    onCapture = null;
  }
};

/** Screen recording: reported at START, so the overlay is in time. */
const startRecordingListener = () => {
  const w = api();
  if (onRecording || typeof w.onScreenRecordingStateChanged !== 'function') {
    return;
  }
  onRecording = (res) => {
    recordingOn = Boolean(res && res.state === 'start');
    telemetry.warn('SECURITY', `Enregistrement d'écran ${recordingOn ? 'démarré' : 'arrêté'}`, {
      platform: platform(),
    });
    setOverlay(recordingOn);
  };
  try {
    w.onScreenRecordingStateChanged(onRecording);
    if (typeof w.getScreenRecordingState === 'function') {
      w.getScreenRecordingState({
        success: (res) => {
          if (res && res.state === 'on') {
            recordingOn = true;
            setOverlay(true);
          }
        },
        fail: () => {},
      });
    }
  } catch (_e) {
    onRecording = null;
  }
};

/** App switcher: `onAppHide` fires before the OS thumbnail. */
const startBackgroundGuard = () => {
  const w = api();
  if (onHide || typeof w.onAppHide !== 'function') {
    return;
  }
  onHide = () => setOverlay(true);
  onShow = () => {
    if (!recordingOn) {
      setOverlay(false);
    }
  };
  try {
    w.onAppHide(onHide);
    if (typeof w.onAppShow === 'function') {
      w.onAppShow(onShow);
    }
  } catch (_e) {
    onHide = null;
    onShow = null;
  }
};

/**
 * Remove one runtime listener, tolerating a runtime without the `off` call.
 * @param {string} name
 * @param {Function|null} fn
 */
const off = (name, fn) => {
  const w = api();
  if (fn && typeof w[name] === 'function') {
    try {
      w[name](fn);
    } catch (_e) {
      // Nothing to do: the listener dies with the page.
    }
  }
};

const install = () => {
  if (installed) {
    return;
  }
  installed = true;
  setMask(true);
  if (isIOS()) {
    startCaptureListener();
  }
  startRecordingListener();
  startBackgroundGuard();
};

const uninstall = () => {
  if (!installed) {
    return;
  }
  installed = false;
  off('offUserCaptureScreen', onCapture);
  off('offScreenRecordingStateChanged', onRecording);
  off('offAppHide', onHide);
  off('offAppShow', onShow);
  onCapture = null;
  onRecording = null;
  onHide = null;
  onShow = null;
  recordingOn = false;
  if (flashTimer) {
    clearTimeout(flashTimer);
    flashTimer = null;
  }
  setOverlay(false);
  // Neither mask lifts itself; leaving one would blank captures of unrelated
  // screens.
  setMask(false);
};

/**
 * Start guarding while `page` shows a code. Idempotent per page.
 * @param {Object} page - the page instance (`this`)
 */
export const guardScreen = (page) => {
  if (!page || guarded.has(page)) {
    return;
  }
  const first = guarded.size === 0;
  guarded.add(page);
  if (overlayUp) {
    try {
      page.setData({ screenGuard: true });
    } catch (_e) {
      // see setOverlay
    }
  }
  if (first) {
    install();
  }
};

/**
 * Stop guarding for `page`. Tears the masks down with the last page.
 * @param {Object} page
 */
export const releaseScreen = (page) => {
  if (page) {
    if (overlayUp && guarded.has(page)) {
      try {
        page.setData({ screenGuard: false });
      } catch (_e) {
        // see setOverlay
      }
    }
    guarded.delete(page);
  }
  if (guarded.size === 0) {
    uninstall();
  }
};

/** @returns {boolean} whether a mask is in force */
export const isScreenGuarded = () => installed;

/** Test hook: forget everything. */
export const resetScreenGuard = () => {
  guarded.clear();
  uninstall();
};

export default { guardScreen, releaseScreen, isScreenGuarded, resetScreenGuard, GUARD_FLASH_MS };
