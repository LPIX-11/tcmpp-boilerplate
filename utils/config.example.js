// ============================================================================
// ENVIRONMENT CONFIGURATION — CONTRACT (copy to utils/config.js)
//
// utils/config.js is gitignored: it names app ids. This file is the committed
// shape. Copy it, fill APP_ID, and never commit the copy.
//
// THE TWO SWITCHES of a build live here, per environment, and nowhere else.
// They are handed to the SDK once at launch (utils/apis/native.js), and the
// app keeps no dev logic of its own beyond that:
//
//   DEV       the SANDBOX. The session is opened with the sandbox broker,
//             and its one-time code is asked of that broker instead of the
//             host — so DevTools and a test phone run the real handshake.
//             Off: the production broker and the host's own code.
//   SIMULATE  host plugins (user, payment, transfer, contacts, scanner)
//             answer from fixtures instead of the host. For DevTools, where
//             there is no host. Ignored unless DEV is on, and refused
//             against a production backend (utils/payment/rail.js).
//
//   DEV + SIMULATE   DevTools: no host, sandbox broker
//   DEV              a test phone on the sandbox: the real host, a broker code
//   neither          production
//
// USE_MOCKS=true short-circuits every withFixture-wrapped BACKEND helper to
// its fixture. Mocks are STRICTLY OPT-IN — with the flag off, a failing call
// surfaces as a real error and the page owns its error state.
// ============================================================================

// 'sandbox'     → the official Sonatel sandbox, no VPN. Fronts the pre-prod DB.
// 'production'  → live customers. Every write is customer-facing.
const ENV = 'sandbox'; // 'sandbox' | 'production'

const CONFIG = {
  sandbox: {
    DEV: true,
    SIMULATE: false,
    USE_MOCKS: false,
    // AUTH BROKER: the MP carries NO client secret and no broker address —
    // the SDK knows where the broker lives (sandbox in DEV, production
    // otherwise) and runs the handshake (`miniSDK.session()`). APP_ID is who
    // is asking. Set GATEWAY_URL only to override the broker's address.
    APP_ID: '<sandbox-broker-app-id>',
    GATEWAY_URL: '',
    // Orange Money merchant for this environment (utils/payment/rail.js).
    // Empty closes the rail: the app refuses to charge.
    MERCHANT_CODE: '',
    API_URL_OVERRIDE: '', // empty = trust the broker's baseUrl
    // Remote feature flags (utils/services/flags.js). Empty = no flag service:
    // nothing is requested and every feature stays on.
    FLAGS_URL: '',
    ASSETS_URL: 'https://api.sandbox.orange-sonatel.com/assets',
    BASE_URL: 'https://api.sandbox.orange-sonatel.com/api/<your-service>/v1', // pre-auth default only
  },
  production: {
    DEV: false,
    SIMULATE: false,
    USE_MOCKS: false,
    APP_ID: '<prod-broker-app-id>',
    GATEWAY_URL: '',
    MERCHANT_CODE: '',
    API_URL_OVERRIDE: '',
    FLAGS_URL: '',
    ASSETS_URL: 'https://api.orange-sonatel.com/assets',
    BASE_URL: 'https://api.orange-sonatel.com/api/<your-service>/v1',
  },
};

export const config = CONFIG[ENV];
