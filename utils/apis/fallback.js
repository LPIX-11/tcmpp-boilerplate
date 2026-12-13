// ============================================================================
// withFixture — OPT-IN mock wrapper for API helpers
//
// Mirrors the portal's services/client.js pattern. MOCKS ARE STRICTLY OPT-IN
// — the fixture serves ONLY when config.USE_MOCKS is
// true. With mocks off, a failing call surfaces as a real error (pages own
// their error states) — never as plausible fictional data. The old automatic
// fallback (401/404/5xx/network → fixture) kept resurrecting Teranga/Sunu
// fixture rows on transient upstream failures and masked real bugs.
//
// Flip USE_MOCKS: true in utils/config.js to demo on fixtures.
//
// ============================================================================

import { config } from '../config.js';
import { createLogger } from '../logger.js';

const log = createLogger('fallback');

/**
 * Wrap a real API call with an OPT-IN fixture path.
 *
 * @template T
 * @param {() => Promise<{success:boolean,data:T,error:any,status:number}>} realFn
 *   Function that performs the real API call (via httpClient). Should return
 *   the unified payload on success and reject with the same shape on failure.
 * @param {() => (T | Promise<T>)} fixtureFn
 *   Function that returns the fixture value (sync or async). ONLY used when
 *   config.USE_MOCKS is true.
 * @returns {Promise<T>} The unwrapped data (real or fixture).
 */
export const withFixture = async (realFn, fixtureFn) => {
  if (config.USE_MOCKS) {
    return fixtureFn();
  }

  try {
    const res = await realFn();
    return res.data;
  } catch (rejectedPayload) {
    const status = (rejectedPayload && rejectedPayload.status) || 0;
    const message =
      (rejectedPayload && rejectedPayload.error && rejectedPayload.error.message) ||
      `API error (${status})`;
    log.warn('live call failed — surfacing error (mocks are opt-in):', status);
    const error = new Error(message);
    // The status travels with the error: a 409 on a confirm means "hold
    // expired" and is handled differently from a 500.
    error.status = status;
    throw error;
  }
};
