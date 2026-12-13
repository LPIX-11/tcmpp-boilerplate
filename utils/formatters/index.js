// ============================================================================
// SHARED FORMATTERS — one import for dates, money and strings.
//
//   import { formatCardDate, formatXOF, truncate } from '../../utils/formatters/index';
//
// Dates (date.js) and money (money.js) are hand-rolled on purpose: TCMPP
// webviews do not reliably carry the fr locale data, so Intl silently
// answers English month names and comma grouping on some devices.
// ============================================================================

export {
  parseApiDate,
  formatTime,
  formatCardDate,
  formatLongDate,
  formatDayMonth,
  dateTile,
  startOfDay,
  daysFromNow,
  MONTHS,
  MONTHS_SHORT,
  DAYS,
  DAYS_SHORT,
} from './date.js';

export { formatXOF, formatPrice, parsePrice } from './money.js';

// ============================================================================
// STRING FORMATTING
// ============================================================================

/**
 * Truncates a string to the specified length with an ellipsis.
 *
 * @param {string} str - String to truncate
 * @param {number} [maxLength=50] - Maximum length
 * @returns {string} Truncated string
 *
 * @example
 * truncate('This is a long string', 10) // 'This is a…'
 */
export const truncate = (str, maxLength = 50) => {
  if (!str || str.length <= maxLength) {
    return str || '';
  }
  return `${str.slice(0, maxLength).trimEnd()}…`;
};
