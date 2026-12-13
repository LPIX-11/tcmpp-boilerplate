// ============================================================================
// APP — lifecycle and boot.
//
// There is no login screen: the host app already authenticated the user and
// hands us the msisdn. Every host call goes through utils/apis/native.js (the
// fleet SDK), configured FIRST with the build's two switches (utils/config.js:
// DEV, SIMULATE). Boot resolves, in order:
//   1. the host user      → msisdn + fullName, normalised by the SDK. A host
//                           that does not answer never blocks the boot: the
//                           app says why (HOST_STATUS) and asks again.
//   2. the machine token  → NOT at boot: the first request opens the session
//                           with the auth broker (utils/apis/auth.js)
//   3. the theme          → --bs-primary* CSS vars for every page root
//
// Pages await getApp().globalData.initPromise in onLoad before reading state,
// and bind `rootStyle` (safe-area insets + theme) on their root view.
// ============================================================================

import { Bus } from './utils/event/index';
import { nativeService } from './utils/apis/native';
import { httpClient } from './utils/apis/http';
import { buildThemeStyle } from './utils/theme';
import { loadBrandFonts } from './utils/fonts';
import { safeAreaStyle } from './utils/safe-area';
import { routeForEntry, describeEntry, maskedEntry } from './utils/services/deeplink';
import {
  hostMissOf,
  hostInfoOf,
  isHostRefusal,
  retryDelayMs,
  shouldReport,
} from './utils/services/host-identity';
import {
  refresh as refreshFlags,
  startAutoRefresh as startFlagsAutoRefresh,
  stopAutoRefresh as stopFlagsAutoRefresh,
  LAUNCH_TIMEOUT_MS as FLAGS_LAUNCH_TIMEOUT_MS,
} from './utils/services/flags';
import { confirmDialog } from './utils/dialog';
import { telemetry } from './utils/telemetry';
import { storage } from './utils/storage';
import { createLogger } from './utils/logger';
import { reportEvent } from './utils/tracking';
import { ANALYTICS_EVENTS, STORAGE_KEYS } from './utils/constants/index';
import { config } from './utils/config';

const log = createLogger('App');

/**
 * EventBus state keys — the ONLY cross-page state contract.
 * Add your app-specific keys here.
 * @constant
 */
const STATE_KEYS = {
  APP_INITIALIZED: 'app.initialized',
  APP_LOADING: 'app.loading',
  NETWORK_CONNECTED: 'network.connected',
  NETWORK_TYPE: 'network.type',
  USER_DATA: 'user.data',
  USER_NAME: 'user.name',
  /**
   * Why the host gave no user, while it gives none: `{code, hostMessage,
   * refused, attempts}`, null once an identity is known. A page shows its
   * « open the host app » state from this, never from a guess.
   */
  HOST_STATUS: 'host.status',
  /**
   * Everything a page binds on its root view: the theme vars AND the
   * safe-area insets. One string, because a page root has one style attribute
   * and splitting it means every page has to remember to bind both.
   */
  ROOT_STYLE: 'root.style',
  /**
   * What followed the « ? » of the URL the host opened us from, normalised
   * (`{page, id, …}` — whatever the link carried). Data for pages to read;
   * never identity, never a price.
   */
  ENTRY_PARAMS: 'entry.params',
};

/**
 * EventBus event names.
 * @constant
 */
const EVENTS = {
  USER_LOADED: 'user.loaded',
  USER_NOT_FOUND: 'user.not_found',
  DATA_REFRESH: 'data.refresh',
  NETWORK_CHANGE: 'network.change',
  APP_ERROR: 'app.error',
  /** Deep-link params arrived (the normalised map), at launch or on a hot start. */
  ENTRY_PARAMS: 'entry.params',
};

/**
 * The brand colour the theme derives from. A white-label app replaces this
 * with the tenant's colour once it is known (and re-publishes ROOT_STYLE).
 */
const BRAND_COLOR = '#085EBD';

/**
 * Where a deep link may send the customer. Keys are the `page` values a link
 * may carry; `detail` receives an `id`. Extend per app.
 */
const ENTRY_ROUTES = {
  pages: {
    home: { method: 'switchTab', url: '/pages/index/index' },
    accueil: { method: 'switchTab', url: '/pages/index/index' },
    demo: { method: 'switchTab', url: '/pages/demo/index' },
  },
  detail: (id) => ({ method: 'navigateTo', url: `/pages/demo/index?id=${encodeURIComponent(id)}` }),
};

/** How long the entry route waits for a first page to exist (ms, per try). */
const ENTRY_NAV_RETRY_MS = 150;
const ENTRY_NAV_TRIES = 20;

/**
 * On a COLD start of the host the deep link may reach the plugin door AFTER
 * our boot (the host finishes its own link handling while we are already
 * up: the same link is sometimes read, sometimes not). The read is repeated
 * at these delays after boot until something arrives; the SDK's one-shot
 * keeps a link from routing twice.
 */
const ENTRY_RETRY_DELAYS_MS = Object.freeze([0, 400, 1000, 2000, 3500, 6000]);

/**
 * The same link read twice within this window is ONE tap: on a cold start the
 * host can hand the params over through both doors a few seconds apart, and
 * a link that mounts its page twice is what the customer sees.
 */
const ENTRY_SAME_LINK_MS = 10 * 1000;

/** One host attempt at the user may take this long; then the app moves on. */
const IDENTITY_ATTEMPT_MS = 3000;

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Is this page instance the one a route URL would open — same page, same query?
 * @param {Object} page - a `getCurrentPages()` entry (`route`, `options`)
 * @param {string} url - `/pages/x/index?a=1&b=2`
 * @returns {boolean}
 */
const onRoute = (page, url) => {
  const [path, query = ''] = String(url || '').split('?');
  if (!page || `/${page.route}` !== path) {
    return false;
  }
  const wanted = {};
  query.split('&').forEach((pair) => {
    const [k, v = ''] = pair.split('=');
    if (k) {
      wanted[decodeURIComponent(k)] = decodeURIComponent(v);
    }
  });
  const have = page.options || {};
  return Object.keys(wanted).every((k) => String(have[k] || '') === wanted[k]);
};

/**
 * Navigate once the first page exists: at launch the route is decided before
 * the home page has mounted, and `navigateTo` on an empty stack fails.
 * @param {{method: 'navigateTo'|'switchTab'|'reLaunch', url: string}} route
 * @param {number} [attempt]
 */
const navigateWhenReady = (route, attempt = 0) => {
  const pages = (typeof getCurrentPages === 'function' && getCurrentPages()) || [];
  if (!pages.length && attempt < ENTRY_NAV_TRIES) {
    setTimeout(() => navigateWhenReady(route, attempt + 1), ENTRY_NAV_RETRY_MS);
    return;
  }
  // Already there: the page on top IS the link's destination with the same
  // query (a second delivery of the same link, or the return from a payment
  // overlay). Pushing it again would stack the page on itself.
  if (pages.length && onRoute(pages[pages.length - 1], route.url)) {
    log.info('entry route already on screen:', route.url);
    return;
  }
  const go = wx[route.method] || wx.navigateTo;
  go({
    url: route.url,
    fail: (err) => log.warn('entry route failed:', route.url, err && err.errMsg),
  });
};

/**
 * ONE attempt at the host user, capped at `IDENTITY_ATTEMPT_MS`: a host that
 * does not answer must never hold the app on a blank screen. Never throws; a
 * miss carries WHY (`miss`: the host's words, or TIMEOUT).
 * @returns {Promise<{msisdn: string|null, fullName: string|null, miss?: import('./utils/services/host-identity').HostMiss}>}
 */
const tryHostUser = () =>
  new Promise((resolve) => {
    const timer = setTimeout(
      () => resolve({ msisdn: null, fullName: null, miss: hostMissOf(null) }),
      IDENTITY_ATTEMPT_MS
    );
    nativeService
      .getUserInfos()
      .then((u) =>
        resolve(
          (u && u.msisdn && u) || {
            msisdn: null,
            fullName: null,
            miss: (u && u.miss) || { code: 'EMPTY', hostMessage: '' },
          }
        )
      )
      .catch((err) => resolve({ msisdn: null, fullName: null, miss: hostMissOf(err) }))
      .finally(() => clearTimeout(timer));
  });

/**
 * The host on this device, for a record: platform, OS, device, the host
 * app's version. Never throws.
 * @returns {ReturnType<typeof hostInfoOf>}
 */
const hostInfo = () => {
  try {
    return hostInfoOf(wx.getSystemInfoSync());
  } catch (e) {
    return hostInfoOf(null);
  }
};

/**
 * Resolve the host user and put the identity on every subsequent request.
 * A miss is published (`HOST_STATUS`) and, sparsely, shipped with the host's
 * version — the one fact a device report needs.
 * @param {number} [attempt] - attempts made so far, this one included
 * @returns {Promise<{msisdn: string|null, fullName: string|null}>}
 */
const resolveHostUser = async (attempt = 1) => {
  const userInfos = await tryHostUser();
  if (userInfos.msisdn) {
    httpClient.setMsisdn(userInfos.msisdn);
    telemetry.tag(userInfos.msisdn);
    Bus.setState(STATE_KEYS.HOST_STATUS, null);
    return userInfos;
  }
  const miss = userInfos.miss || hostMissOf(null);
  Bus.setState(STATE_KEYS.HOST_STATUS, {
    ...miss,
    refused: isHostRefusal(miss),
    attempts: attempt,
  });
  if (shouldReport(attempt)) {
    telemetry.warn('BOOT', 'Hôte : utilisateur indisponible', { attempt, ...miss, ...hostInfo() });
  }
  return userInfos;
};

// ============================================================================
// MONEY PATH
//
// Payment is `nativeService.pay(order)` (the SDK's `miniSDK.pay`, through
// utils/apis/native.js) — it builds the host request, handles the
// identical-transaction prompt, and flags a debit it could not confirm. The
// boilerplate carries ONLY that call: the oracle / pending-order / resolution
// engines (verify-before-re-pay after an uncertain debit, resume a resolution
// on the next launch) are app-specific and live downstream. A failure is
// read with utils/payment/outcome.js. The invariants those engines protect
// are written up in docs/17-money-path.md — read it before you sell
// anything, then wire your backend to them.
// ============================================================================

App({
  /**
   * App launch — stores initialization as a promise so pages never race it.
   * @param {Object} [options] - launch options (`{path, query, scene}`)
   */
  onLaunch(options) {
    telemetry.init({ appName: 'tcmpp-boilerplate', mirrorToConsole: Boolean(config.DEV) });
    // The host SDK first: identity, the session, payment, contacts, the
    // scanner, the masks and the deep link all go through it. The identical-
    // payment prompt is asked with the app's own dialog.
    nativeService.configureHost({ confirm: confirmDialog });
    reportEvent(ANALYTICS_EVENTS.APP_LAUNCH);

    // Brand faces, declared globally. Never awaited: a late face swaps in, a
    // refused one leaves the system stack.
    loadBrandFonts().catch(() => {});

    Bus.setState(STATE_KEYS.APP_LOADING, true);
    Bus.setState(STATE_KEYS.APP_INITIALIZED, false);

    // The insets are readable synchronously, and a screen that paints before
    // anything resolves still must not sit under the notch. The theme rides
    // in the same string.
    this.publishRootStyle(BRAND_COLOR);

    // Fire-and-forget, never awaited: reads answer from the cached blob, and
    // nothing on the launch path may wait on the flag service. A build with
    // no FLAGS_URL asks nothing.
    refreshFlags({ force: true, timeout: FLAGS_LAUNCH_TIMEOUT_MS });
    startFlagsAutoRefresh();

    this.checkForUpdates();
    this.setupNetworkListener();

    this.globalData.initPromise = this.initializeApp()
      .catch((error) => {
        log.error('initialization failed:', error);
      })
      .finally(() => {
        Bus.setState(STATE_KEYS.APP_LOADING, false);
      });

    this.handleEntry(options, 'launch');
  },

  /**
   * Publish the string every page root binds: safe-area insets + theme.
   * Call again when the brand colour changes (a tenant resolved at boot).
   * @param {string} primaryColor - "#RRGGBB"
   */
  publishRootStyle(primaryColor) {
    Bus.setState(
      STATE_KEYS.ROOT_STYLE,
      `${safeAreaStyle()} ${buildThemeStyle(primaryColor)}`.trim()
    );
  },

  /**
   * What the host handed over when it opened us from a URL
   * (`…/miniapps/<appId>??a=b`): read it, publish it, log it masked, and
   * route once the app is up when the keys name a destination.
   *
   * The SDK reads both doors — the host's one-shot `getDeeplinkParams` and
   * the launch/show options, where TCMPP puts `MiniStartOptions.params` — and
   * is one-shot itself across `onShow` repeats: the show that follows a cold
   * start and every resume from background carry the SAME options and answer
   * null, so a customer never gets re-routed by switching apps. A hot start
   * from a NEW link resolves and routes. Routing stays here: the keys are
   * app vocabulary, not the SDK's.
   * @param {Object} [options] - launch / show options (`{path, query, scene, referrerInfo, extendData}`)
   * @param {'launch'|'show'} phase
   */
  async handleEntry(options, phase) {
    let params = await this.readEntry(options);
    if (!params && phase === 'launch') {
      // A COLD start of the host: the plugin bridge may not have been ready
      // when onLaunch fired, and the host may still be finishing its own
      // link handling when we are already up. Read again, patiently.
      await this.globalData.initPromise;
      params = await this.readEntryPatiently(options);
    }
    if (!params) {
      return;
    }
    // One tap, two doors: the host's copy a few seconds after the launch
    // options (its bridge was not ready for the first read) is the SAME link.
    const key = JSON.stringify(
      Object.keys(params)
        .sort()
        .map((k) => [k, params[k]])
    );
    const last = this._entryLast || {};
    if (last.key === key && Date.now() - last.at < ENTRY_SAME_LINK_MS) {
      telemetry.info('ENTRY', 'Même lien relu, ignoré', { phase, sinceMs: Date.now() - last.at });
      return;
    }
    this._entryLast = { key, at: Date.now() };
    Bus.setState(STATE_KEYS.ENTRY_PARAMS, params);
    Bus.emit(EVENTS.ENTRY_PARAMS, params);
    telemetry.info('ENTRY', 'Paramètres de lancement reçus', { phase, ...maskedEntry(params) });
    // Readable in DevTools › Storage, and by support on a device.
    storage.set(STORAGE_KEYS.ENTRY_LAST, { at: Date.now(), phase, params });
    const route = routeForEntry(params, ENTRY_ROUTES);
    await this.globalData.initPromise;
    if (config.DEV) {
      wx.showToast({ title: describeEntry(params), icon: 'none', duration: 4000 });
    }
    if (route) {
      navigateWhenReady(route);
    }
  },

  /**
   * One read of the deep link; a failure is logged, never thrown.
   * @param {Object} [options]
   * @returns {Promise<Object<string, string>|null>}
   */
  async readEntry(options) {
    try {
      const params = await nativeService.readDeeplink(options);
      return params && Object.keys(params).length ? params : null;
    } catch (err) {
      log.warn('entry read failed:', err && err.message);
      return null;
    }
  },

  /**
   * The post-boot reads of a cold start, at ENTRY_RETRY_DELAYS_MS, until one
   * answers.
   * @param {Object} [options]
   * @returns {Promise<Object<string, string>|null>}
   */
  async readEntryPatiently(options) {
    const started = Date.now();
    for (let i = 0; i < ENTRY_RETRY_DELAYS_MS.length; i += 1) {
      const wait = ENTRY_RETRY_DELAYS_MS[i] - (Date.now() - started);
      if (wait > 0) {
        await sleep(wait);
      }
      const params = await this.readEntry(options);
      if (params) {
        telemetry.info('ENTRY', 'Lien lu après le démarrage', { attempt: i + 1 });
        return params;
      }
    }
    return null;
  },

  /**
   * Boot sequence. Each step is one job; failures degrade rather than block.
   */
  async initializeApp() {
    const user = await resolveHostUser();

    if (!user.msisdn) {
      // The host did not answer in time. The app does NOT wait for it: the
      // boot ends here — the screens show their « open the host app » state
      // (HOST_STATUS says why) — and the host is asked again, backing off,
      // until it answers.
      reportEvent(ANALYTICS_EVENTS.USER_LOAD_FAILED);
      Bus.setState(STATE_KEYS.APP_INITIALIZED, true);
      Bus.emit(EVENTS.USER_NOT_FOUND);
      this.watchIdentity();
      return;
    }

    await this.adoptUser(user);
    Bus.setState(STATE_KEYS.APP_INITIALIZED, true);
  },

  /**
   * The identity, once the host gave it: in the state, and the pages told
   * (`USER_LOADED`).
   * @param {{msisdn: string, fullName: string|null}} user
   * @returns {Promise<void>}
   */
  async adoptUser(user) {
    Bus.setState(STATE_KEYS.USER_DATA, { msisdn: user.msisdn, fullName: user.fullName });
    Bus.setState(STATE_KEYS.USER_NAME, user.fullName);
    reportEvent(ANALYTICS_EVENTS.USER_LOADED);

    // Step 2: load your app's data here (tenant, catalogue…). Run independent
    // reads side by side: the first screen waits on all of them.
    // const [tenant] = await Promise.all([tenantAPI.me(), …]);
    // this.publishRootStyle(tenant.primaryColor);

    // Step 3: settle any unfinished business here. An app that sells things
    // recovers a debit that may have landed before a crash BEFORE anything
    // else asks for the network — the engine for that lives downstream (see
    // docs/17-money-path.md).

    Bus.emit(EVENTS.USER_LOADED);
  },

  /**
   * Ask the host for the user again (3 s, then doubling to 30 s) until it
   * answers; one loop at a time, stopped once an identity is known.
   * @returns {void}
   */
  watchIdentity() {
    if (this._identityTimer) {
      return;
    }
    // The boot's own attempt was the first.
    let attempts = 1;
    const attempt = async () => {
      this._identityTimer = null;
      if ((Bus.getState(STATE_KEYS.USER_DATA) || {}).msisdn) {
        return;
      }
      attempts += 1;
      const user = await resolveHostUser(attempts);
      if (user.msisdn) {
        telemetry.info('BOOT', 'Utilisateur hôte obtenu après relance', { attempts });
        await this.adoptUser(user);
        return;
      }
      this._identityTimer = setTimeout(attempt, retryDelayMs(attempts));
    };
    this._identityTimer = setTimeout(attempt, retryDelayMs(attempts));
  },

  /**
   * @param {Object} [options] - show options
   */
  onShow(options) {
    refreshFlags();
    startFlagsAutoRefresh();
    if (Bus.getState(STATE_KEYS.APP_INITIALIZED)) {
      // A hot start from a new link: fresh options (or a fresh host copy)
      // brought us back to the front. Same options as last time = a resume.
      this.handleEntry(options, 'show');
    }
  },

  onHide() {
    // A backgrounded app does not keep polling the flag service. Cleanup
    // your own background work here too (clear intervals…).
    stopFlagsAutoRefresh();
  },

  /**
   * Global JS error handler.
   * @param {string} msg - Error message
   */
  onError(msg) {
    log.error('uncaught error:', msg);
    Bus.emit(EVENTS.APP_ERROR, { type: 'error', message: msg });
  },

  /**
   * Unhandled promise rejection handler.
   * @param {Object} res - { reason, promise }
   */
  onUnhandledRejection(res) {
    log.error('unhandled rejection:', res.reason);
    Bus.emit(EVENTS.APP_ERROR, { type: 'unhandledRejection', reason: res.reason });
  },

  /**
   * Navigation to a page that doesn't exist.
   * @param {Object} res - { path, query, isEntryPage }
   */
  onPageNotFound(res) {
    log.warn('page not found:', res.path);
    wx.switchTab({ url: '/pages/index/index' });
  },

  /**
   * Forces an update when one is ready. Mini programs are cached on-device —
   * without this, users can sit on a stale version indefinitely.
   */
  checkForUpdates() {
    if (!wx.getUpdateManager) {
      return;
    }

    const updateManager = wx.getUpdateManager();

    updateManager.onUpdateReady(() => {
      wx.showModal({
        title: 'Mise à jour disponible',
        content: 'Une nouvelle version est prête. Redémarre pour l’appliquer.',
        showCancel: false,
        success: () => updateManager.applyUpdate(),
      });
    });

    updateManager.onUpdateFailed(() => {
      log.warn('update download failed');
    });
  },

  /**
   * Tracks connectivity so pages can react (banner, queued actions).
   */
  setupNetworkListener() {
    wx.getNetworkType({
      success: (res) => {
        Bus.setState(STATE_KEYS.NETWORK_TYPE, res.networkType);
        Bus.setState(STATE_KEYS.NETWORK_CONNECTED, res.networkType !== 'none');
      },
    });

    wx.onNetworkStatusChange((res) => {
      Bus.setState(STATE_KEYS.NETWORK_TYPE, res.networkType);
      Bus.setState(STATE_KEYS.NETWORK_CONNECTED, res.isConnected);
      Bus.emit(EVENTS.NETWORK_CHANGE, { type: res.networkType, connected: res.isConnected });
    });
  },

  /**
   * Global data accessible via getApp().globalData.
   */
  globalData: {
    /** @type {Object} Event bus for cross-page communication */
    eventBus: Bus,

    /** @type {Promise|null} Resolves when boot completes */
    initPromise: null,

    STATE_KEYS,
    EVENTS,
  },
});
