// ============================================================================
// DATES — French, hand-rolled.
//
// Deliberately NOT `toLocaleDateString`/`Intl`: TCMPP webviews do not reliably
// carry the fr locale data, so month names silently come back English on some
// devices — and a kickoff time is not something to discover was wrong at the
// turnstile.
//
// The API serves naive local ISO (`2026-09-05T19:00:00`, no offset). `new Date`
// treats that form as LOCAL time per spec, but runtimes have disagreed about
// it, so the parser below reads the components explicitly rather than trusting
// the engine. An hour of drift here moves a match.
// ============================================================================

const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

/** Abbreviations as French actually writes them — « juin » and « août » don't shorten. */
const MONTHS_SHORT = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
];

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const DAYS_SHORT = ['Dim.', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'];

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/;

/**
 * Parse an API date string into a local Date, reading the components rather
 * than delegating to the engine's ISO handling.
 *
 * @param {string|Date|null|undefined} value
 * @returns {Date|null} null when unparseable
 */
export const parseApiDate = (value) => {
  if (value instanceof Date) {
    return isNaN(value.getTime()) ? null : value;
  }
  const match = ISO_RE.exec(String(value || '').trim());
  if (!match) {
    return null;
  }
  const [, y, mo, d, h, mi, s] = match;
  const date = new Date(
    Number(y),
    Number(mo) - 1,
    Number(d),
    Number(h || 0),
    Number(mi || 0),
    Number(s || 0)
  );
  return isNaN(date.getTime()) ? null : date;
};

/**
 * « 19:00 »
 * @param {string|Date} value
 * @returns {string} '' when unparseable
 */
export const formatTime = (value) => {
  const d = parseApiDate(value);
  if (!d) {
    return '';
  }
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/**
 * « Ven. 5 sept. · 19:00 » — the feed card's date line.
 * @param {string|Date} value
 * @returns {string} '' when unparseable
 */
export const formatCardDate = (value) => {
  const d = parseApiDate(value);
  if (!d) {
    return '';
  }
  return `${DAYS_SHORT[d.getDay()]} ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} · ${formatTime(d)}`;
};

/**
 * « Vendredi 5 septembre 2026 » — the event page's date line.
 * @param {string|Date} value
 * @returns {string} '' when unparseable
 */
export const formatLongDate = (value) => {
  const d = parseApiDate(value);
  if (!d) {
    return '';
  }
  const day = DAYS[d.getDay()];
  return `${day.charAt(0).toUpperCase()}${day.slice(1)} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

/**
 * « 27 sept. » — compact, for a ticket stub.
 * @param {string|Date} value
 * @returns {string} '' when unparseable
 */
export const formatDayMonth = (value) => {
  const d = parseApiDate(value);
  if (!d) {
    return '';
  }
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
};

/** Tile abbreviations: three letters, no dot, uppercase — a calendar leaf. */
const DAYS_TILE = ['DIM', 'LUN', 'MAR', 'MER', 'JEU', 'VEN', 'SAM'];
const MONTHS_TILE = [
  'JANV',
  'FÉVR',
  'MARS',
  'AVR',
  'MAI',
  'JUIN',
  'JUIL',
  'AOÛT',
  'SEPT',
  'OCT',
  'NOV',
  'DÉC',
];

/**
 * @typedef {Object} DateTile
 * @property {string} dow  « SAM »
 * @property {string} day  « 26 »
 * @property {string} mon  « SEPT »
 * @property {string} time « 19:00 »
 */

/**
 * The calendar-leaf tile a card wears: day-of-week, day, month, time.
 * « When » is the first thing a supporter scans, so it gets its own object
 * rather than a line of prose.
 *
 * @param {string|Date} value
 * @returns {DateTile|null} null when unparseable — the tile is then not drawn
 */
export const dateTile = (value) => {
  const d = parseApiDate(value);
  if (!d) {
    return null;
  }
  return {
    dow: DAYS_TILE[d.getDay()],
    day: String(d.getDate()),
    mon: MONTHS_TILE[d.getMonth()],
    time: formatTime(d),
  };
};

/**
 * Local midnight of a date — the anchor every day-difference is measured from,
 * so « demain » does not flip at an arbitrary hour.
 * @param {Date} date
 * @returns {Date}
 */
export const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

/**
 * Whole days from `now`'s midnight to `value`'s midnight. Negative = past.
 * @param {string|Date} value
 * @param {Date} now
 * @returns {number|null} null when unparseable
 */
export const daysFromNow = (value, now) => {
  const d = parseApiDate(value);
  if (!d) {
    return null;
  }
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  return Math.round((startOfDay(d).getTime() - startOfDay(now).getTime()) / MS_PER_DAY);
};

export { MONTHS, MONTHS_SHORT, DAYS, DAYS_SHORT };
