// ============================================================================
// A Senegalese mobile as the API stores it: nine digits starting with 7.
// The rule lives in the fleet SDK (one copy for every mini-program); this
// file re-exports it, the one pure-helper exception to « only
// utils/apis/native.js imports the SDK » (utils/sdk-boundary.test.js).
// ============================================================================

export { normaliseMsisdn, isSenegalMobile } from '../../sdk/index.js';

/**
 * A number the way a screen may show it — `77•••••71` — or '' when it is
 * too short to be one. The same shape the SDK's telemetry mask uses.
 * @param {string|null|undefined} msisdn
 * @returns {string}
 */
export const maskMsisdn = (msisdn) => {
  const digits = String(msisdn || '').replace(/\D/g, '');
  return digits.length < 6 ? '' : `${digits.slice(0, 2)}•••••${digits.slice(-2)}`;
};
