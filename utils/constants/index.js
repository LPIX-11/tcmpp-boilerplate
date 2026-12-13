// ============================================================================
// APPLICATION CONSTANTS
// Centralized configuration values — no magic numbers, no magic strings.
// Everything an app customises lives here; app ids AND the build's two
// switches (DEV, SIMULATE) live in utils/config.js (gitignored, see
// utils/config.example.js) — a build is a config, never an edited constant.
// ============================================================================

// ============================================================================
// STORAGE KEYS
// ============================================================================

/**
 * Prefix for every storage key. Change it per app: a shared device may host
 * several mini-programs built on this foundation, and their ledgers must
 * never collide.
 * @readonly
 * @type {string}
 */
export const STORAGE_PREFIX = 'app_';

/**
 * Local storage key names.
 * @readonly
 * @enum {string}
 */
export const STORAGE_KEYS = Object.freeze({
  /** Broker access token (storage fallback — memory is the source of truth) */
  TK_ACCESS: `${STORAGE_PREFIX}sp1`,

  /** Broker token expiry timestamp */
  TK_EXP: `${STORAGE_PREFIX}sp2`,

  /** Broker-returned upstream base URL */
  BASE_URL: `${STORAGE_PREFIX}sp3`,

  /** The merchant code the broker served with the session (see payment/rail.js) */
  MERCHANT_CODE: `${STORAGE_PREFIX}mc`,

  /** Cached user data */
  USER_DATA: `${STORAGE_PREFIX}user_data`,

  /**
   * MONEY-SAFETY: debts owed to the customer. Written before every
   * merchantPay, removed only once the purchase is fulfilled. Never clear.
   */
  PENDING_ORDER: `${STORAGE_PREFIX}pending_order`,

  /** MONEY-SAFETY: txn ids that already fulfilled an order (no double-issue). */
  CLAIMED_TXN: `${STORAGE_PREFIX}claimed_txn`,

  /** Server-minus-local clock offset (ms), from the gateway's Date header (services/clock.js). */
  CLOCK_OFFSET: `${STORAGE_PREFIX}clock_offset`,

  /** The last deep-link params the host handed over (support can read it in DevTools › Storage). */
  ENTRY_LAST: `${STORAGE_PREFIX}entry_last`,

  /** The last feature-flag blob that reached this device (services/flags.js). */
  FEATURE_FLAGS: `${STORAGE_PREFIX}feature_flags`,
});

// ============================================================================
// AUTH CONFIGURATION
// ============================================================================

/**
 * Authentication constants (mini-app auth broker — no client secret ships).
 * @readonly
 */
export const AUTH_CONFIG = Object.freeze({
  /** Re-auth at most this often even when the broker grants longer (ms) */
  RENEWAL_INTERVAL_MS: 3 * 60 * 1000,

  /** Safety margin subtracted from the broker's expiresIn (ms) */
  EXPIRY_BUFFER_MS: 30 * 1000,
});

// ============================================================================
// HTTP CONFIGURATION
// ============================================================================

/**
 * HTTP client constants.
 * @readonly
 */
export const HTTP_CONFIG = Object.freeze({
  /** Default request timeout (milliseconds) */
  DEFAULT_TIMEOUT_MS: 30000,

  /** Session ID prefix for tracking */
  SESSION_PREFIX: 'APP',

  /** Session-grouping header — every call of one visit shares this value */
  HEADER_CLIENT_REF: 'X-Client-Ref',

  /** Per-call correlation header — joins our record to the backend's */
  HEADER_REQUEST_ID: 'X-Request-Id',

  /**
   * Customer identity header — every customer-scoped call carries it so the
   * backend knows which msisdn is acting under the machine token. Set once at
   * boot from the host's user info (see app.js initializeApp).
   */
  HEADER_CUSTOMER_MSISDN: 'X-Customer-MSISDN',

  /**
   * Attribution headers (platform convention): who acts, with what
   * authority, for whom, through which channel. Only the ones with a value
   * are sent — see HttpClient.setActingRole / setOrganisationId.
   */
  HEADER_ACTING_USER: 'X-Acting-User',
  HEADER_ACTING_ROLE: 'X-Acting-Role',
  HEADER_ACTING_ORG: 'X-Acting-Org',
  HEADER_CHANNEL: 'X-Channel',

  /** This client's X-Channel value (a web portal would send PORTAL). */
  CHANNEL: 'MAXIT_MINIAPP',
});

// ============================================================================
// PAYMENT CONFIGURATION (Orange Money merchantPay)
// ============================================================================

/**
 * Merchant identity for the host's merchantPay plugin.
 *
 * `receiver` on the payment payload is the MERCHANT CODE, the account the
 * money lands on; the msisdn is the shared Sonatel merchant-pay line.
 *
 * MERCHANT_CODE here is the LAST fallback: the broker serves the real one
 * with the session and the generated config carries one per environment
 * (utils/payment/rail.js resolves them in that order). It stays 0 so a build
 * that lost both refuses to debit (`merchantCode()` answers '0', see
 * docs/17-money-path.md): a code of 0 on a live payload would send real money to nowhere.
 * @readonly
 */
export const PAYMENT_CONFIG = Object.freeze({
  MERCHANT_MSISDN: 777777777,
  MERCHANT_CODE: 0,
  MERCHANT_NAME: 'Mon Application',
  FEES: 0,
  MESSAGE: 'Paiement',
  APP_INFO: 'tcmpp-boilerplate',
  CURRENCY: 'XOF',
  /** Prefix of the order ids checkout mints (`<PREFIX>-<base36 time>-<random>`). */
  ORDER_PREFIX: 'ORD',
});

// ============================================================================
// ANALYTICS EVENTS
// ============================================================================

/**
 * Analytics event names for platform reporting (utils/tracking.js). Sonatel
 * allocates one prefix per mini-program (`00xSN_XXX_`); ask for yours and
 * replace the placeholder below before shipping.
 * @readonly
 */
export const ANALYTICS_PREFIX = '000SN_APP_';

/**
 * The event catalogue. Add your funnel here; keep the names in one place so
 * the dashboards and the code agree.
 * @readonly
 */
export const ANALYTICS_EVENTS = Object.freeze({
  APP_LAUNCH: `${ANALYTICS_PREFIX}app_launch`,
  USER_LOADED: `${ANALYTICS_PREFIX}user_loaded`,
  USER_LOAD_FAILED: `${ANALYTICS_PREFIX}user_load_failed`,

  // Purchase funnel
  CHECKOUT_INITIATED: `${ANALYTICS_PREFIX}checkout_initiated`,
  PAYMENT_INITIATED: `${ANALYTICS_PREFIX}payment_initiated`,
  PAYMENT_SUCCESS: `${ANALYTICS_PREFIX}payment_success`,
  PAYMENT_FAILED: `${ANALYTICS_PREFIX}payment_failed`,
  PAYMENT_CANCELLED: `${ANALYTICS_PREFIX}payment_cancelled`,

  // Money-safety recovery (the "corrected by the mini-app itself" counter)
  RECOVERY_ISSUED: `${ANALYTICS_PREFIX}recovery_issued`,
  RECOVERY_NO_DEBIT: `${ANALYTICS_PREFIX}recovery_no_debit`,

  // Errors
  ERROR_UNKNOWN: `${ANALYTICS_PREFIX}error_unknown`,
});

// ============================================================================
// DEV FALLBACK DATA
// ============================================================================

/**
 * The persona and the contact book the SDK's simulation answers with
 * (`config.DEV && config.SIMULATE`, handed over in utils/apis/native.js#configureHost).
 * Never an identity of last resort: a host that refuses gives NO user, in
 * dev as in production — a placeholder msisdn on a real phone lets someone
 * pay for an order that lands on the placeholder.
 * @readonly
 */
export const DEV_FALLBACK = Object.freeze({
  MSISDN: '770000001',
  FULL_NAME: 'Dev User',
  /** The simulator has no contact list: a few names to pick from. */
  CONTACTS: Object.freeze([
    { name: 'Abdoulaye Ndiaye', msisdn: ['777917330'] },
    { name: 'Fatou Sow', msisdn: ['776335377'] },
    { name: 'Ousmane Diop', msisdn: ['775236991'] },
    { name: 'Awa Bâ', msisdn: ['770112233'] },
  ]),
});

// ============================================================================
// USER-FACING MESSAGES
// ============================================================================

/**
 * User-facing error messages. French: every mini-program on this foundation
 * ships to a French-speaking market, and the API's own English `detail`
 * lines go to telemetry, never to the screen.
 * @readonly
 */
export const ERROR_MESSAGES = Object.freeze({
  NETWORK_ERROR: 'Connexion interrompue. Réessaie.',
  AUTH_FAILED: 'Authentification impossible.',
  NOT_FOUND: 'Introuvable.',
  SERVER_ERROR: 'Service indisponible. Réessaie dans un instant.',
  UNKNOWN_ERROR: 'Une erreur est survenue.',
  TIMEOUT: 'Le service met trop de temps à répondre.',
});

/**
 * User-facing success messages.
 * @readonly
 */
export const SUCCESS_MESSAGES = Object.freeze({
  SAVED: 'Enregistré.',
  UPDATED: 'Mis à jour.',
  DELETED: 'Supprimé.',
  SUBMITTED: 'Envoyé.',
});
