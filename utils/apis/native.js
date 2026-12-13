// ============================================================================
// HOST — the Max It host through the fleet SDK (`sdk/index.js`, vendored by
// `npx @sonatel-os/maxit-mini-sdk update`).
//
// Identity, the broker session, Orange Money (merchant payment and transfer),
// the contact book, the scanner, the capture mask and the deep link all go
// through `miniSDK`: the host's quirks — a failure answered through the
// success callback, a msisdn as the subscriber typed it, `contactList` empty
// when handed a `data` field, the one-shot deep-link params, the launch
// options repeated on every resume — are handled once in the SDK, not here.
//
// This file is the ONLY place the app calls the SDK from, so a page never
// depends on the SDK's surface directly and a change of SDK touches one
// file. `utils/sdk-boundary.test.js` enforces it.
// ============================================================================

import { miniSDK, ERROR_CODES, isHostError, maskParams } from '../../sdk/index.js';
import { DEV_FALLBACK } from '../constants/index.js';
import { config } from '../config.js';
import { simulationAllowed, isProductionBackend } from '../payment/rail.js';
import { createLogger } from '../logger.js';
import { hostMissOf } from '../services/host-identity.js';

const log = createLogger('native');

export { ERROR_CODES, isHostError, maskParams };

/**
 * Configure the SDK once at launch (`app.js#onLaunch`, before anything else).
 *
 * The app keeps no dev logic of its own beyond handing over the two switches
 * of its config (utils/config.js): every call — the session included — is
 * made the same way in DevTools, on a test phone and in production, and the
 * SDK decides what answers.
 *   - `dev` (`config.DEV`): the SANDBOX — the session is opened with the
 *     sandbox broker, and its one-time code is asked of that broker instead
 *     of the host, so DevTools and a test phone run the real handshake.
 *   - `simulate` (`config.DEV && config.SIMULATE`, never against production
 *     — `rail.js#simulationAllowed`): host plugins answer from fixtures. Off,
 *     a dev build talks to the real host like production does.
 *
 * The dev persona and the dev contact book are the app's own fixtures.
 * @param {{confirm?: (message: string) => Promise<boolean>}} [options] -
 *   `confirm`: the app's dialog for the « transaction identique — continuer ? »
 *   prompt (the SDK falls back to `wx.showModal`)
 * @returns {void}
 */
export const configureHost = ({ confirm } = {}) => {
  const [firstName, ...rest] = String(DEV_FALLBACK.FULL_NAME || '').split(' ');
  if (config.DEV && config.SIMULATE && isProductionBackend()) {
    log.warn('simulation refused: production backend — the host pays for real');
  }
  miniSDK.configure({
    dev: Boolean(config.DEV),
    simulate: simulationAllowed(),
    // The SDK knows where the broker lives (sandbox in dev, production
    // otherwise); config.GATEWAY_URL only overrides it.
    broker: { appId: config.APP_ID, gatewayUrl: config.GATEWAY_URL || '' },
    fixtures: {
      user: { msisdn: DEV_FALLBACK.MSISDN, firstName, lastName: rest.join(' ') },
      contacts: DEV_FALLBACK.CONTACTS,
    },
    ...(typeof confirm === 'function' ? { confirm } : {}),
    log: (level, api, message, ctx) => {
      const write = log[level] || log.info;
      if (ctx === undefined) {
        write(`${api}: ${message}`);
      } else {
        write(`${api}: ${message}`, ctx);
      }
    },
  });
};

/**
 * The host user — the app's ONLY identity source (no login screen: the host
 * already authenticated them). The SDK normalises the msisdn to nine digits
 * and builds the name from the parts the host actually sent.
 *
 * ONE host call per attempt (`maxAttempts: 1`): the SDK's own retries outlast
 * the app's cap on an attempt (`app.js`), so the app's loop retries instead,
 * backing off. A miss carries WHY (`miss`). Never throws.
 *
 * NO dev persona here. The dev identity exists in exactly one place — the
 * SDK's fixtures, served when the simulation is on (`configureHost`). A
 * dev build on a real phone with the simulation off must never hand a
 * placeholder user to someone whose host refused: that person could pay with
 * their own wallet for an order landing on the placeholder's number.
 *
 * @async
 * @returns {Promise<{msisdn: string|null, fullName: string|null, miss?: import('../services/host-identity.js').HostMiss}>}
 */
export const getUserInfos = async () => {
  try {
    const { msisdn, fullName } = await miniSDK.user({ maxAttempts: 1 });
    return { msisdn, fullName };
  } catch (error) {
    log.warn('user unavailable:', error && error.message);
    return { msisdn: null, fullName: null, miss: hostMissOf(error) };
  }
};

/**
 * The app's session with its backend, through the auth broker: a one-time
 * code (from the host, or from the sandbox broker in dev) exchanged for the
 * upstream token. No secret ships in the mini-program. Caching the token and
 * asking again before it expires is `utils/apis/auth.js`.
 * @returns {Promise<{accessToken: string, baseUrl: string, expiresIn: number|null}>}
 * @throws {import('../../sdk/index.js').HostError} INVALID (no APP_ID),
 *   REFUSED (the broker said no), UNAVAILABLE / TIMEOUT (no answer)
 */
export const openSession = () => miniSDK.session();

/**
 * The device's contacts, through the host. Never throws: a refusal or an
 * absent plugin is an empty list, and the page offers a typed number instead.
 * @returns {Promise<Array<{name: string, msisdn: string[]}>>}
 */
export const getContacts = async () => {
  try {
    return await miniSDK.contacts();
  } catch (error) {
    log.warn('contactList refused:', error && error.message);
    return [];
  }
};

/**
 * The host camera, once. Prefer `utils/helpers/scan.js`, which turns the
 * SDK's error codes into outcomes and keeps chained scans alive.
 * @param {{cameraOnly?: boolean}} [options]
 * @returns {Promise<{code: string, albumAllowed: boolean}>}
 * @throws {import('../../sdk/index.js').HostError}
 */
export const scan = (options) => miniSDK.scan(options);

/**
 * Mask (or unmask) the screen in captures, on whichever platform this is:
 * Android's `setVisualEffectOnCapture`, the host's `block_screen` on iOS.
 * The host's mask is HOST-WIDE and does not lift itself, so `false` matters
 * as much as `true`. Never simulated, deliberately. Prefer
 * `utils/services/screen-guard.js`, which reference-counts the pages.
 * @param {boolean} [on=true]
 * @returns {Promise<{platform: string, masked: boolean}>}
 */
export const protectScreen = (on = true) => miniSDK.screen.protect(on === true);

/**
 * The deep link the host opened us from, both doors merged (the host's
 * one-shot `getDeeplinkParams` over the launch options, where TCMPP puts
 * `MiniStartOptions.params`). ONE-SHOT across `onShow` repeats: the same
 * options on a resume answer null, a new link resolves.
 * @param {Object} [options] - the FULL launch / show options
 * @returns {Promise<Object<string, string>|null>}
 */
export const readDeeplink = (options) => miniSDK.deeplink({ launch: options });

// ============================================================================
// ORANGE MONEY
// ============================================================================

/**
 * An Orange Money merchant payment. The order is plain (`amount · receiver ·
 * receiverName · description · orderId · reference`); the SDK builds what the
 * host's `merchantPay` expects, waits the ten minutes a PIN sheet may take,
 * handles the « transaction identique — continuer ? » prompt, reads the txnid
 * whatever the host named it, and rejects a `HostError` whose `uncertain`
 * flag says whether the money MAY have moved. Read a failure with
 * `utils/payment/outcome.js`, never with a regex. See docs/17-money-path.md.
 *
 * @param {Object} order
 * @param {{onIdentical?: (message: string) => Promise<boolean>}} [options]
 * @returns {Promise<{txnid: string, confirmedIdentical: boolean, sent: Object}>}
 * @throws {import('../../sdk/index.js').HostError}
 */
export const pay = (order, options = {}) => miniSDK.pay(order, options);

/**
 * A person-to-person Orange Money transfer, from the host's user to another
 * subscriber. The host takes the sender from its own session and computes
 * the fees itself. Same failure rules as `pay`.
 * @param {{amount: number, receiver: string, receiverName?: string, message?: string}} order
 * @returns {Promise<{txnid: string, sender: string, sent: Object}>}
 * @throws {import('../../sdk/index.js').HostError}
 */
export const transfer = (order) => miniSDK.transfer(order);

// ============================================================================
// ADD YOUR HOST CALLS HERE
// ============================================================================

// A plugin the SDK does not wrap yet goes through its raw door, HERE:
// export const share = (data) => miniSDK.raw.invoke('share', data, { strict: false });

export const nativeService = {
  configureHost,
  getUserInfos,
  openSession,
  getContacts,
  scan,
  protectScreen,
  readDeeplink,
  pay,
  transfer,
};
