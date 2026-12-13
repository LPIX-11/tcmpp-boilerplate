// ============================================================================
// MONEY — XOF, no minor unit.
//
// Two registers:
//   body / cards / lists  →  « 2 000 F »
//   invoice lines         →  « 2 000 XOF »   (full code, stated once)
//
// Space-separated thousands, never a comma and never a decimal. Render every
// number this produces with `font-variant-numeric: tabular-nums` — a price
// column that shifts as digits change is the cheapest tell of an amateur app.
//
// Deliberately NOT `Intl.NumberFormat`: TCMPP webviews do not reliably carry
// the fr locale data, so the grouping silently changes on some devices.
// ============================================================================

/**
 * No-break space: keeps « 2 000 » from wrapping mid-number. The NARROW one
 * (U+202F) read as « 3000F » in the DevTools simulator — its font has no
 * glyph for it — and Android fonts are not safer; U+00A0 renders everywhere.
 */
const THIN_SPACE = ' ';

/**
 * Group an integer's digits in threes.
 * @param {number} value - Non-negative integer
 * @returns {string}
 */
const group = (value) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, THIN_SPACE);

/**
 * Format an amount in XOF.
 *
 * @param {number|string|null|undefined} amount - Amount; non-numeric yields '—'
 * @param {Object} [options]
 * @param {boolean} [options.code=false] - Use « XOF » instead of « F »
 * @returns {string} e.g. « 2 000 F », « 2 000 XOF », or '—'
 */
export const formatXOF = (amount, { code = false } = {}) => {
  const n = typeof amount === 'string' ? Number(amount) : amount;
  if (typeof n !== 'number' || !isFinite(n)) {
    return '—';
  }
  const rounded = Math.round(Math.abs(n));
  const sign = n < 0 ? '-' : '';
  return `${sign}${group(rounded)}${THIN_SPACE}${code ? 'XOF' : 'F'}`;
};

/**
 * A PRICE as the customer reads it: « Gratuit » for 0, the amount otherwise.
 * The one rule every price slot shares, so a free item never reads « 0 F »
 * — and never reads as a payment. Missing data stays '—' through formatXOF.
 *
 * @param {number|string|null|undefined} amount
 * @returns {string}
 */
export const formatPrice = (amount) => {
  const n = typeof amount === 'string' ? Number(amount) : amount;
  if (typeof n === 'number' && isFinite(n) && Math.round(Math.abs(n)) === 0) {
    return 'Gratuit';
  }
  return formatXOF(n);
};

/**
 * Parses a formatted price string back to a number.
 *
 * @param {string} formatted - « 2 000 F », « 2000 XOF »…
 * @returns {number} Numeric amount, 0 when nothing numeric is found
 */
export const parsePrice = (formatted) => {
  if (!formatted) {
    return 0;
  }
  const numeric = String(formatted).replace(/[^\d.-]/g, '');
  return parseFloat(numeric) || 0;
};
