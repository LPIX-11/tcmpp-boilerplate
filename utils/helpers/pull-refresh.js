// ============================================================================
// PULL TO REFRESH — the one way a page answers onPullDownRefresh.
//
// Each page says WHAT to reload; this says how a pull behaves everywhere:
//   - the spinner always stops: when the reload ends, fails, or hangs past
//     PULL_REFRESH_TIMEOUT_MS (a slow backend never freezes the page);
//   - it stays up at least PULL_REFRESH_MIN_MS, so a fast reload doesn't
//     flicker;
//   - a second pull while one runs only stops its own spinner;
//   - a page can refuse (`blocked`) — a payment in progress is never
//     disturbed by a reload.
// ============================================================================

import { createLogger } from '../logger.js';

const log = createLogger('PullRefresh');

/** A reload that takes longer than this stops the spinner anyway (ms). */
export const PULL_REFRESH_TIMEOUT_MS = 10_000;

/** Shortest time the spinner stays visible (ms). */
export const PULL_REFRESH_MIN_MS = 400;

/** @param {number} ms */
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Stop the native spinner; never throws (absent in some runtimes). */
const stopSpinner = () => {
  try {
    wx.stopPullDownRefresh();
  } catch (error) {
    log.warn('stopPullDownRefresh failed', { error: error?.message });
  }
};

/**
 * Run a page's reload for a pull-down.
 * @param {Object} page - The page instance (`this`)
 * @param {() => Promise<any>} reload - What the page reloads
 * @param {{blocked?: boolean}} [options] - `blocked`: do nothing (e.g. paying)
 * @returns {Promise<boolean>} Once done: true when the reload ran, false when
 *   it was refused (blocked, or a pull already running)
 */
export async function pullRefresh(page, reload, { blocked = false } = {}) {
  if (blocked || page._pullRefreshing) {
    stopSpinner();
    return false;
  }
  page._pullRefreshing = true;
  const startedAt = Date.now();
  let timer = null;
  try {
    await Promise.race([
      Promise.resolve().then(reload),
      new Promise((resolve) => {
        timer = setTimeout(() => {
          log.warn('reload still running — spinner stopped', { ms: PULL_REFRESH_TIMEOUT_MS });
          resolve();
        }, PULL_REFRESH_TIMEOUT_MS);
      }),
    ]);
  } catch (error) {
    log.warn('reload failed', { error: error?.message });
  } finally {
    clearTimeout(timer);
    const elapsed = Date.now() - startedAt;
    if (elapsed < PULL_REFRESH_MIN_MS) {
      await wait(PULL_REFRESH_MIN_MS - elapsed);
    }
    stopSpinner();
    page._pullRefreshing = false;
  }
  return true;
}
