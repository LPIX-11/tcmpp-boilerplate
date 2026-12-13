// ============================================================================
// TELEMETRY — TCMPP realtime cloud logging
//
// Ships structured, business-readable logs to the TCMPP cloud through
// wx.getRealtimeLogManager(), so production behavior is observable without a
// console export. Filter tags (msisdn, order/checkout ids) let support pull
// one customer's whole session from the cloud console.
//
// PORTABLE MODULE — zero project imports, drop the file into any TCMPP
// mini-program and call telemetry.init() once in app.js. Every call is
// wrapped: telemetry can never throw into, slow down, or crash the app.
// The runtime batches and uploads asynchronously; the only real cost is
// payload size, so values are truncated and binary-ish blobs are stripped.
// ============================================================================

/** @type {number} Max characters kept for any single string value */
const VALUE_MAX_CHARS = 300;

/** @type {number} Max characters for a serialized context object */
const CONTEXT_MAX_CHARS = 1500;

/** @type {number} Recognize base64/data-URI style blobs worth stripping */
const BLOB_MIN_CHARS = 512;

/** @type {Object|null} Lazy realtime manager (null = unsupported runtime) */
let manager = null;

/** @type {boolean} */
let initialized = false;

/** @type {{ appName: string, mirrorToConsole: boolean }} */
let config = { appName: 'app', mirrorToConsole: false };

/**
 * Resolve the realtime log manager once, defensively.
 * @returns {Object|null} Manager or null when the runtime lacks the API
 */
const getManager = () => {
  if (manager) {
    return manager;
  }
  try {
    if (typeof wx !== 'undefined' && typeof wx.getRealtimeLogManager === 'function') {
      manager = wx.getRealtimeLogManager();
    }
  } catch (e) {
    manager = null;
  }
  return manager;
};

/**
 * Truncate one value for shipping: caps strings, strips obvious blobs
 * (base64 images and the like), flattens Errors to their message.
 * @param {*} value - Raw value
 * @returns {*} Ship-safe value
 */
const safeValue = (value) => {
  if (value instanceof Error) {
    return value.message;
  }
  if (typeof value === 'string') {
    if (value.length >= BLOB_MIN_CHARS || value.startsWith('data:')) {
      return `[blob ${value.length} chars]`;
    }
    return value.length > VALUE_MAX_CHARS ? `${value.slice(0, VALUE_MAX_CHARS)}…` : value;
  }
  return value;
};

/**
 * Serialize a context object to a bounded JSON string.
 * @param {Object} [ctx] - Structured context
 * @returns {string} JSON string, or '' when there is nothing to say
 */
const serialize = (ctx) => {
  if (!ctx || typeof ctx !== 'object') {
    return '';
  }
  try {
    const json = JSON.stringify(ctx, (_key, value) => safeValue(value));
    return json.length > CONTEXT_MAX_CHARS ? `${json.slice(0, CONTEXT_MAX_CHARS)}…` : json;
  } catch (e) {
    return '[unserializable]';
  }
};

/**
 * Emit one entry to the cloud (and optionally the console).
 * @param {'info'|'warn'|'error'} level - Severity
 * @param {string} tag - Domain tag, e.g. 'ACHAT', 'HTTP', 'NATIF'
 * @param {string} message - Human/business-readable message
 * @param {Object} [ctx] - Structured context (truncated, blob-stripped)
 */
const emit = (level, tag, message, ctx) => {
  const line = `[${tag}] ${message}`;
  const payload = serialize(ctx);
  try {
    const rt = getManager();
    if (rt && typeof rt[level] === 'function') {
      if (payload) {
        rt[level](line, payload);
      } else {
        rt[level](line);
      }
    }
  } catch (e) {
    /* telemetry must never break the app */
  }
  if (config.mirrorToConsole) {
    // eslint-disable-next-line no-console
    console.log(`[RT:${level}]`, line, payload || '');
  }
};

export const telemetry = {
  /**
   * Configure once at app launch.
   * @param {Object} [options]
   * @param {string} [options.appName] - Shown as the first filter tag
   * @param {boolean} [options.mirrorToConsole] - Echo entries to the console (dev)
   */
  init(options = {}) {
    if (initialized) {
      return;
    }
    initialized = true;
    config = { ...config, ...options };
    this.tag(config.appName);
    emit('info', 'APP', 'Télémétrie initialisée');
  },

  /**
   * Attach a cloud-searchable filter value to this session — msisdn,
   * checkoutId, orderId… Support filters the cloud console by these.
   * @param {string|number} value - Filter value
   */
  tag(value) {
    if (value === null || value === undefined || value === '') {
      return;
    }
    try {
      const rt = getManager();
      if (rt && typeof rt.addFilterMsg === 'function') {
        rt.addFilterMsg(String(value));
      }
    } catch (e) {
      /* ignore */
    }
  },

  /**
   * Business events and lifecycle milestones.
   * @param {string} tag - Domain tag
   * @param {string} message - Readable message
   * @param {Object} [ctx] - Structured context
   */
  info(tag, message, ctx) {
    emit('info', tag, message, ctx);
  },

  /**
   * Recoverable issues and degraded behavior.
   * @param {string} tag - Domain tag
   * @param {string} message - Readable message
   * @param {Object} [ctx] - Structured context
   */
  warn(tag, message, ctx) {
    emit('warn', tag, message, ctx);
  },

  /**
   * Failures that need attention.
   * @param {string} tag - Domain tag
   * @param {string} message - Readable message
   * @param {Object} [ctx] - Structured context
   */
  error(tag, message, ctx) {
    emit('error', tag, message, ctx);
  },
};

export default telemetry;
