// ============================================================================
// LOGGER — the app's only logging surface.
//
// Wraps telemetry so every module ships STRUCTURED entries (cloud-searchable,
// level-tagged) instead of raw console calls, while keeping the console
// mirror developers rely on in DevTools:
//
//   const log = createLogger('fare');
//   log.debug('draft resolved', draft);   // dev (config.DEV) console only, never shipped
//   log.warn('booking failed:', err);     // telemetry warn (+ dev console)
//
// Levels: debug = development noise, info = business events, warn =
// recoverable issues, error = failures that need attention.
//
// NEVER log secrets or PII — no tokens, no msisdn, no full names.
// ============================================================================

import { telemetry } from './telemetry.js';
import { config } from './config.js';

/**
 * Render one log argument as a short, safe string.
 * @param {*} value
 * @returns {string}
 */
const stringify = (value) => {
  if (value instanceof Error) {
    return value.message;
  }
  if (typeof value === 'string') {
    return value;
  }
  try {
    return JSON.stringify(value);
  } catch (err) {
    return String(value);
  }
};

/**
 * Split variadic log args into a message + a structured context, so callers
 * can keep writing `log.warn('failed:', err)` and still ship structure.
 * @param {any[]} args
 * @returns {{message: string, context: (Object|undefined)}}
 */
const shape = (args) => {
  const [first, ...rest] = args;
  return {
    message: stringify(first),
    context: rest.length > 0 ? { detail: rest.map(stringify).join(' ') } : undefined,
  };
};

/**
 * Build a logger bound to a module tag.
 * @param {string} tag - domain tag, e.g. 'fare', 'checkout', 'App'
 * @returns {{debug: Function, info: Function, warn: Function, error: Function}}
 */
export const createLogger = (tag) => ({
  debug(...args) {
    if (config.DEV) {
      console.log(`[${tag}]`, ...args);
    }
  },
  info(...args) {
    const { message, context } = shape(args);
    telemetry.info(tag, message, context);
  },
  warn(...args) {
    const { message, context } = shape(args);
    telemetry.warn(tag, message, context);
  },
  error(...args) {
    const { message, context } = shape(args);
    telemetry.error(tag, message, context);
  },
});

export default createLogger;
