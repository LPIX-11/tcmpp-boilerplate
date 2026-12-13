# App Lifecycle

`app.js` is the entry point for the entire mini-program. It runs once and stays alive for the app's lifetime. Boot configures the host SDK, publishes the root style, then resolves the host user — without ever blocking on a host that does not answer — and reads the deep link. The broker token is not fetched here: `httpClient` awaits `auth()` before every request.

## STATE_KEYS and EVENTS

Defined at the top of `app.js`, these are the contract for EventBus state and events:

```javascript
const STATE_KEYS = {
  APP_INITIALIZED: 'app.initialized',     // boolean — true when init completes
  APP_LOADING: 'app.loading',             // boolean — true during initialization
  NETWORK_CONNECTED: 'network.connected', // boolean — current connectivity
  NETWORK_TYPE: 'network.type',           // string — 'wifi', '4g', 'none', etc.
  USER_DATA: 'user.data',                 // object — { msisdn, fullName }
  USER_NAME: 'user.name',                 // string — display name
  HOST_STATUS: 'host.status',             // object|null — why the host gave no user: { code, hostMessage, refused, attempts }
  ROOT_STYLE: 'root.style',               // string — safe-area insets + theme, bound on every page root
  ENTRY_PARAMS: 'entry.params',           // object — the deep link's params, normalised
};

const EVENTS = {
  USER_LOADED: 'user.loaded',             // fired when user data is ready
  USER_NOT_FOUND: 'user.not_found',       // fired when no user found
  DATA_REFRESH: 'data.refresh',           // trigger data reload
  NETWORK_CHANGE: 'network.change',       // fired on connectivity change
  APP_ERROR: 'app.error',                 // fired on any uncaught error
  ENTRY_PARAMS: 'entry.params',           // deep-link params arrived
};
```

**To extend:** Add your keys to `STATE_KEYS` and `EVENTS`, then use them in pages via `app.globalData.STATE_KEYS`.

## onLaunch() Flow

```javascript
onLaunch(options) {
  telemetry.init({ appName: 'tcmpp-boilerplate', mirrorToConsole: Boolean(config.DEV) });
  nativeService.configureHost({ confirm: confirmDialog });  // 1. The host SDK, before anything calls it
  reportEvent(ANALYTICS_EVENTS.APP_LAUNCH);
  loadBrandFonts().catch(() => {});            // never awaited

  Bus.setState(STATE_KEYS.APP_LOADING, true);
  Bus.setState(STATE_KEYS.APP_INITIALIZED, false);
  this.publishRootStyle(BRAND_COLOR);          // insets are readable synchronously

  refreshFlags({ force: true, timeout: FLAGS_LAUNCH_TIMEOUT_MS });  // 2. Feature flags: fire-and-forget
  startFlagsAutoRefresh();

  this.checkForUpdates();                      // 3. Force-update check
  this.setupNetworkListener();                 // 4. Network monitoring

  this.globalData.initPromise = this.initializeApp()   // 5. Async init stored as Promise
    .catch((error) => log.error('initialization failed:', error))
    .finally(() => Bus.setState(STATE_KEYS.APP_LOADING, false));

  this.handleEntry(options, 'launch');         // 6. Deep link, if the host opened us from a URL
},
```

`configureHost` hands the SDK the build's two switches (`config.DEV`, `config.SIMULATE`), the broker `APP_ID`, the dev fixtures and the app's own dialog (`utils/dialog.js#confirmDialog`) for the « transaction identique — continuer ? » prompt. It runs first because identity, the session, payment, contacts, the scanner, the capture mask and the deep link all go through the SDK. See [API Layer](06-api-layer.md#the-host-boundary).

The flag refresh is never awaited: reads answer from the cached blob, and a build with no `config.FLAGS_URL` requests nothing.

### The initPromise Pattern

**Problem:** Pages load before app data is ready. If a page reads user data in `onLoad()`, it may get `undefined`.

**Solution:** Store the initialization as a Promise. Pages `await` it:

```javascript
async onLoad() {
  const { eventBus } = app.globalData;
  // Bind the root style FIRST: the screen must not paint under the notch while boot runs.
  this.setData({ rootStyle: eventBus.getState(STATE_KEYS.ROOT_STYLE) || '' });
  this._unsubRoot = eventBus.onState(STATE_KEYS.ROOT_STYLE, (style) => this.setData({ rootStyle: style }));

  await app.globalData.initPromise;  // Blocks until app init completes
  const user = eventBus.getState(STATE_KEYS.USER_DATA);
  this.setData({ userName: user?.fullName });
}
```

A page that only reads the API can instead push the await down into its API module — pages never racing boot is the point, not the ceremony.

## initializeApp()

```javascript
async initializeApp() {
  // 1. The host user: ONE attempt, capped at 3 s (IDENTITY_ATTEMPT_MS). Never throws.
  const user = await resolveHostUser();

  if (!user.msisdn) {
    // The app does NOT wait for the host: the boot ends here.
    reportEvent(ANALYTICS_EVENTS.USER_LOAD_FAILED);
    Bus.setState(STATE_KEYS.APP_INITIALIZED, true);
    Bus.emit(EVENTS.USER_NOT_FOUND);   // the screens show the "open the host app" state
    this.watchIdentity();              // ask again, backing off, until the host answers
    return;
  }

  await this.adoptUser(user);
  Bus.setState(STATE_KEYS.APP_INITIALIZED, true);
}

async adoptUser(user) {
  Bus.setState(STATE_KEYS.USER_DATA, { msisdn: user.msisdn, fullName: user.fullName });
  Bus.setState(STATE_KEYS.USER_NAME, user.fullName);
  reportEvent(ANALYTICS_EVENTS.USER_LOADED);

  // Your data: run independent reads side by side; re-theme if a tenant resolves
  // const [tenant] = await Promise.all([tenantAPI.me(), …]);
  // this.publishRootStyle(tenant.primaryColor);

  // Unfinished business: an app that sells recovers an uncertain debit here (engine downstream)

  Bus.emit(EVENTS.USER_LOADED);
}
```

Each step is one job; failures degrade rather than block. The token itself is never fetched here: `httpClient` awaits `auth()` before every request.

### The host user

`resolveHostUser()` makes one call to `nativeService.getUserInfos()` (the SDK normalises the msisdn to nine digits and builds the name from the parts the host sent), raced against a 3 s timer.

- **A user**: the msisdn is set on `httpClient` and `telemetry`, and `STATE_KEYS.HOST_STATUS` is cleared.
- **A miss**: `STATE_KEYS.HOST_STATUS` is published as `{ code, hostMessage, refused, attempts }` — `code` is the SDK's error code, or `TIMEOUT` (no answer in time) or `EMPTY` (an answer without a msisdn); `refused` tells a host that answered no from one that stayed silent. A page shows its « open the host app » state from this, never from a guess. The miss is shipped to telemetry sparsely (attempts 1, 2, 5, 10, 20, 50, then every 100th) with the platform and the host app's version.

`watchIdentity()` then asks again — after 3 s, doubling to a 30 s ceiling (`utils/services/host-identity.js#retryDelayMs`) — one loop at a time, until the host answers; `adoptUser()` then publishes the identity and emits `USER_LOADED`. A page that needs the user must therefore handle both `USER_NOT_FOUND` and a later `USER_LOADED`.

There is no dev placeholder identity: the dev persona exists only in the SDK's fixtures, served when the simulation is on (`config.DEV && config.SIMULATE`). A dev build on a real phone whose host refuses gets no user, like production.

## ROOT_STYLE

`publishRootStyle(colour)` concatenates `safeAreaStyle()` (measured `--safe-top`, `--safe-bottom`, `--topbar-right`, in px) and `buildThemeStyle(colour)` (`--bs-primary`, `-strong`, `-soft`, `-ink`). Every page binds it:

```xml
<view class="page" style="{{ rootStyle }}">…</view>
```

Components with style isolation (the custom tab bar) read the Bus instead. See [Device & Security](19-device-and-security.md).

## Deep links — handleEntry()

Called at launch and on every `onShow` once initialised.

1. **Read** — `nativeService.readDeeplink(options)`. The SDK reads both doors (the host's one-shot `getDeeplinkParams` and the launch / show options) and normalises what it finds. It is one-shot across `onShow` repeats: the show that follows a cold start and every resume from background carry the same options and answer `null`, so switching apps never re-routes the customer; a hot start from a new link resolves.
2. **Read again, patiently** — on a cold launch with nothing read, the app waits for `initPromise` and re-reads at 0, 0.4, 1, 2, 3.5 and 6 s (`ENTRY_RETRY_DELAYS_MS`): the host may deliver the link after our boot.
3. **Same link, once** — the same params read twice within 10 s (`ENTRY_SAME_LINK_MS`) are one tap, and the second read is ignored.
4. **Publish** — `STATE_KEYS.ENTRY_PARAMS` and `EVENTS.ENTRY_PARAMS`, a masked `ENTRY` telemetry line, and the last set in storage (`STORAGE_KEYS.ENTRY_LAST`). When `config.DEV` is on, a toast shows the masked params.
5. **Route** — `routeForEntry(params, ENTRY_ROUTES)` (`utils/services/deeplink.js`) once `initPromise` resolves. `navigateWhenReady` waits for a first page to exist and skips a route already on screen (same page, same query), so a page is never stacked on itself.

Routing stays in the app: the keys are app vocabulary, not the SDK's. Extend the `ENTRY_ROUTES` table at the top of `app.js`. A link's params are data, never identity nor price.

## The money path

`app.js` wires no payment engine. The debit is `nativeService.pay(order)`; the only wiring here is the `confirm` hook given to `configureHost`, so the identical-transaction prompt is asked with the app's dialog. An app that sells settles unfinished business in `adoptUser()` (a debit that may have landed before a crash, before anything else asks for the network); that engine is app-specific and lives downstream. See [Money Path](17-money-path.md).

## Update Manager

Mini-programs are cached on-device. Without explicit update checks, users can be stuck on old versions indefinitely.

```javascript
checkForUpdates() {
  if (!wx.getUpdateManager) return;
  const updateManager = wx.getUpdateManager();
  updateManager.onUpdateReady(() => {
    wx.showModal({
      title: 'Mise à jour disponible',
      content: 'Une nouvelle version est prête. Redémarre pour l’appliquer.',
      showCancel: false,
      success: () => updateManager.applyUpdate(),
    });
  });
}
```

## Network Monitoring

Tracks connectivity so pages can react to offline/online transitions. **Listeners receive the value** (the change record comes second):

```javascript
const unsub = Bus.onState(STATE_KEYS.NETWORK_CONNECTED, (connected) => {
  if (!connected) showToast('Hors ligne', 'error');
});
```

## Error Handlers

Three global catchers, all logging through the logger (never `console`):

| Handler | Catches | Example |
|---------|---------|---------|
| `onError(msg)` | Uncaught synchronous JS errors | Undefined variable access |
| `onUnhandledRejection(res)` | Forgotten `.catch()` on Promises | Unhandled API failure |
| `onPageNotFound(res)` | Navigation to non-existent pages | `switchTab` to home |

All errors emit `EVENTS.APP_ERROR` for centralized handling (analytics, monitoring).

## globalData

Accessible from any page via `getApp().globalData`:

```javascript
globalData: {
  eventBus: Bus,           // The EventBus singleton
  initPromise: null,       // Resolves when initialization completes
  STATE_KEYS,              // State key constants
  EVENTS,                  // Event name constants
}
```

`getApp().publishRootStyle(colour)` is the method a page or a service calls when the brand colour changes.

## onShow / onHide

```javascript
onShow(options) {
  refreshFlags();                       // throttled; a new blob reaches subscribed pages
  startFlagsAutoRefresh();
  if (Bus.getState(STATE_KEYS.APP_INITIALIZED)) {
    this.handleEntry(options, 'show');  // a hot start from a new link; same options = a resume
  }
},
onHide() {
  stopFlagsAutoRefresh();               // a backgrounded app does not poll; clear your own timers here too
},
```

## Extending app.js

### Adding a new state key

1. Add to `STATE_KEYS`
2. Set it during initialization or in a page: `Bus.setState(STATE_KEYS.MY_DATA, value)`
3. Subscribe in pages: `Bus.onState(STATE_KEYS.MY_DATA, (value) => { … })`

### Adding initialization steps

Add to `adoptUser()`, which runs once the host gave a user — at boot, or later from `watchIdentity()`; keep each step one job and let it degrade rather than block.

## See Also

- [EventBus Guide](05-eventbus-guide.md) — Full API reference
- [API Layer](06-api-layer.md) — How `nativeService.getUserInfos()` and the broker work
- [Device & Security](19-device-and-security.md) — safe area, theme, deep links
- [Money Path](17-money-path.md) — the payment call and the invariants around it
