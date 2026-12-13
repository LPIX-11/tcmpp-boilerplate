// ============================================================================
// IDENTITY — the host's user as the APIs accept them.
//
// The host hands the msisdn as the subscriber registered it (`+221 77…`,
// `22177…`, with spaces) and the name as two free fields (`undefined` when
// one is missing). Backends validate the msisdn at nine digits and names at
// a bounded length, and answer a bare 400 otherwise — a share of real users
// then fails where others succeed (stadium incident, 2026-10-28). Everything
// keyed on the customer must use ONE shape: the SDK's `miniSDK.user()`
// normalises the msisdn (nine digits) and builds the name where the host
// hands them over; what stays here is the BACKEND's own cap on a name, which
// any backend-bound call applies.
// ============================================================================

/** The default cap on a customer name sent to a backend. */
export const CUSTOMER_NAME_MAX = 50;

/** What a backend reads when the host gave no usable name. */
export const CUSTOMER_NAME_FALLBACK = 'Client';

/**
 * A customer's name as a backend accepts it: trimmed, inner spaces
 * collapsed, cut on a word boundary at `max` characters, never empty.
 * @param {*} fullName
 * @param {number} [max=CUSTOMER_NAME_MAX]
 * @returns {string}
 */
export const customerNameOf = (fullName, max = CUSTOMER_NAME_MAX) => {
  const clean = String(fullName === undefined || fullName === null ? '' : fullName)
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) {
    return CUSTOMER_NAME_FALLBACK;
  }
  if (clean.length <= max) {
    return clean;
  }
  const cut = clean.slice(0, max);
  const atWord = cut.lastIndexOf(' ');
  return (atWord > max / 2 ? cut.slice(0, atWord) : cut).trim();
};
