# Project Architecture

## High-Level Overview

```
┌────────────────────────────────────────────────────────────────────┐
│                               app.js                                │
│  Bus · initPromise · ROOT_STYLE · host identity · deep links ·      │
│  flags · error handlers · network · update manager                  │
└──────────────┬────────────────────────────────┬────────────────────┘
               │                                │
    ┌──────────▼──────────┐          ┌──────────▼──────────┐   ┌──────────────────┐
    │        Pages         │          │     Components       │   │  custom-tab-bar   │
    │  pages/index/        │          │  components/ui/      │   │  (brand from Bus) │
    │  pages/demo/         │          │  app-button, modal,  │   └──────────────────┘
    │  bind {{rootStyle}}  │          │  nav-bar, stepper…   │
    └──────────┬───────────┘          └─────────────────────┘
               │
    ┌──────────▼────────────────────────────────────────────────────┐
    │                          Utils Layer                           │
    │                                                                │
    │  services/   flags · host-identity · clock · deeplink ·        │
    │              screen-guard · rolling-code                       │
    │  payment/    rail · outcome                                    │
    │                                                                │
    │  apis/       <resource>.js ──► withFixture ──► httpClient      │
    │                                                │ await auth()  │
    │              auth.js (session cache) ◄─────────┘               │
    │                │ openSession()                                 │
    │              native.js (the host boundary)                     │
    │                                                                │
    │  event/ (Bus) · json-sculpt/ · mappers/ · fixtures/            │
    │  logger · telemetry · tracking · theme · safe-area · fonts     │
    │  dialog · qr/ · crypto/ · helpers/ · formatters/ · behaviors/  │
    │  wxs/ · storage · constants · config (gitignored)              │
    └───────────────────────────────┬────────────────────────────────┘
                                    │ utils/apis/native.js ONLY
    ┌───────────────────────────────▼────────────────────────────────┐
    │  sdk/  @sonatel-os/maxit-mini-sdk (vendored, obfuscated build)  │
    │  user · session · pay · transfer · contacts · scan · screen ·   │
    │  deeplink                                                       │
    └────────────────────────────────────────────────────────────────┘
```

**The host boundary.** `utils/apis/native.js` is the only file that calls the SDK; pages, components and services import `nativeService` from it. `utils/sdk-boundary.test.js` enforces the rule (one exception: `utils/helpers/msisdn.js` re-exports the SDK's msisdn rule). The build's two switches, `config.DEV` and `config.SIMULATE` (`utils/config.js`), are handed to the SDK once at launch; no other module branches on them to fake a host answer.

## Data Flow: App Launch → First Render

```
1. App() constructor
   └─► onLaunch(options)
       ├─► telemetry.init()                      // cloud logs on, first
       ├─► nativeService.configureHost({ confirm: confirmDialog })   // the SDK: config.DEV, config.SIMULATE, broker appId
       ├─► loadBrandFonts()                      // never awaited
       ├─► publishRootStyle(BRAND_COLOR)         // safe-area px + theme tokens → Bus 'root.style'
       ├─► refreshFlags({ force }) · startFlagsAutoRefresh()         // fire-and-forget, never awaited
       ├─► checkForUpdates() · setupNetworkListener()
       ├─► initializeApp()  ──stored as──► globalData.initPromise
       │   ├─► nativeService.getUserInfos()      // ONE host attempt, capped at 3 s, never throws
       │   ├─ user ─► httpClient.setMsisdn() · telemetry.tag()
       │   │          adoptUser(): Bus.setState('user.data', { msisdn, fullName }) · Bus.emit('user.loaded')
       │   └─ miss ─► Bus.setState('host.status', { code, hostMessage, refused, attempts })
       │              Bus.emit('user.not_found') · watchIdentity()   // retries 3 s → 30 s until adoptUser()
       │   (either way: Bus.setState('app.initialized', true) — the boot never blocks on the host)
       └─► handleEntry(options, 'launch')        // nativeService.readDeeplink → 'entry.params' → route

2. Page.onLoad()
   ├─► setData({ rootStyle: Bus.getState('root.style') })   // never under the notch
   └─► await app.globalData.initPromise
       └─► Bus.getState / Bus.onState (listeners receive the VALUE)
       └─► this.setData({ ... })
```

## Data Flow: API Call

```
Page method
  └─► productsAPI.list()
      ├─► withFixture(realFn, fixtureFn)        // fixture ONLY if config.USE_MOCKS
      │   └─► httpClient.get('/products', { query })
      │       ├─► await auth()                   // cached token, single-flight, renewed before expiry
      │       │     └─► openSession() (native.js → the SDK): one-time code from the host
      │       │         (from the sandbox broker when config.DEV) → exchanged with the broker
      │       │     → { accessToken, baseUrl, expiresIn, merchantCode? } → setToken · setBaseUrl · rail
      │       └─► wx.request({ headers: Authorization, X-Customer-MSISDN, X-Acting-User,
      │                        X-Channel, X-Client-Ref, X-Request-Id, … })
      │           ├─► Date header → services/clock.js
      │           ├─► 401 → invalidateToken(refused) → the call is replayed ONCE on a fresh token
      │           └─► resolves { success, data, … } or rejects { status, error: { message } }
      │                                                       (messageOf: problem details)
      └─► sculpt.data({ data: raw, to: Schema })  // the wire shape never reaches the page
```

## Data Flow: A Payment

```
Page ──► nativeService.pay({ amount, receiver: merchantCode(), receiverName, description, orderId, reference })
          │   (utils/apis/native.js → the SDK: builds the host's merchantPay request, waits up to ten
          │    minutes for the PIN sheet, asks « transaction identique — continuer ? » through confirmDialog)
          ├─► resolves { txnid, confirmedIdentical, sent }
          └─► rejects a HostError ──► paymentFailure(err)            // utils/payment/outcome.js
                 cancelled · declined · not_sent · duplicate_lock    → definitely not debited
                 uncertain                                           → the money MAY have moved
```

The boilerplate carries that call, `nativeService.transfer` (person to person), the merchant-code rail (`utils/payment/rail.js`) and the failure reader. The engine around it — a debt recorded before the debit, a verification oracle, recovery at the next launch, a resolution screen — is app-specific and lives downstream. [Money Path](17-money-path.md) states the invariants it must keep.

## State Management: EventBus

The EventBus (singleton `Bus`) is the single source of truth for shared app state.

```
┌─────────────┐                    ┌──────────────┐
│   app.js    │  Bus.setState()    │   page.js    │
│ initializeApp──────────────────►│ Bus.onState() │  ← listener gets (value, changeRecord)
│             │  'user.data'       │  ↓            │
└─────────────┘                    │  setData()    │
                                   └──────────────┘
```

**Two subscription patterns in this boilerplate:**

1. **Manual** (pages/index) — Direct `Bus.onState()` + cleanup in `onUnload`
2. **Helper-based** (pages/demo) — `createPageHelpers(this, bindings)` auto-subscribes

`utils/event/*` and `utils/json-sculpt/*` are shared SDK across the fleet: fix consumers, never fork the engines.

## Module Dependency Graph

```
app.js
  ├── utils/event/index.js          (Bus)
  ├── utils/apis/native.js          (nativeService)
  ├── utils/apis/http.js            (httpClient.setMsisdn)
  ├── utils/theme.js · utils/safe-area.js · utils/fonts.js · utils/dialog.js
  ├── utils/services/deeplink.js · utils/services/host-identity.js · utils/services/flags.js
  ├── utils/telemetry.js · utils/logger.js · utils/tracking.js · utils/storage.js
  └── utils/config.js · utils/constants/index.js

utils/apis/native.js
  ├── sdk/index.js                  (miniSDK — the only importer, with helpers/msisdn.js)
  ├── utils/payment/rail.js         (simulationAllowed, isProductionBackend)
  ├── utils/services/host-identity.js (hostMissOf)
  └── utils/config.js · utils/constants/index.js (DEV_FALLBACK fixtures)

utils/apis/<resource>.js
  ├── utils/apis/http.js            (httpClient)
  ├── utils/apis/fallback.js        (withFixture)
  ├── utils/json-sculpt/sculpt.js   (sculpt)
  ├── utils/mappers/*.sculpt.js     (schemas)
  └── utils/fixtures/*.js

utils/apis/http.js
  ├── utils/apis/auth.js            (auth — circular with http, resolved at call time)
  ├── utils/services/clock.js       (noteServerDate)
  ├── utils/config.js               (config.BASE_URL)
  └── utils/constants/index.js      (HTTP_CONFIG)

utils/apis/auth.js
  ├── utils/apis/native.js          (openSession)
  ├── utils/payment/rail.js         (setSessionMerchantCode)
  └── utils/config.js · utils/constants/index.js

utils/helpers/scan.js · utils/services/screen-guard.js · utils/services/deeplink.js
  └── utils/apis/native.js          (scan · protectScreen · maskParams)

every module ──► utils/logger.js ──► utils/telemetry.js
```

## Error Handling Strategy

| Layer | Mechanism | Catches |
|-------|-----------|---------|
| `app.js onError` | Global sync handler | Uncaught errors from any page |
| `app.js onUnhandledRejection` | Global async handler | Forgotten `.catch()` on Promises |
| `app.js onPageNotFound` | 404 handler | Navigation to non-existent pages |
| `loadingBehavior.withLoading()` | Page-level try/catch | Async operations with UI feedback |
| `paymentFailure()` | `PAYMENT_FAILURE` value from the SDK's `HostError` | Every payment failure, by what happened to the money |
| `nativeService.getUserInfos()` · `getContacts()` | Never throw | A host that refuses or does not answer (`miss` says why; an empty list) |
| `withFixture()` | Throws `Error` with `status` | Live API failures (never a silent fixture) |
| `retryAsync()` | Retry with backoff | Flaky API calls |
| `httpClient` 401 replay | One replay on a fresh token | A token the gateway refused |
| `httpClient` | Unified response | HTTP errors → `{ success: false, status, error: { message } }` |
| `storage.js` · `telemetry.js` · `tracking.js` | Silent try/catch | Quota, corruption, missing runtime APIs |

## File Naming Conventions

| Pattern | Example | Used For |
|---------|---------|----------|
| `index.js` in folder | `components/ui/button/index.js` | Components, modules |
| 4-file set | `.js`, `.wxml`, `.wxss`, `.json` | Pages and components |
| `*.sculpt.js` | `mappers/example.sculpt.js` | Sculpt transformation schemas |
| `*.test.js` beside the module | `services/clock.test.js` | Vitest unit tests (never shipped) |
| `.wxs` | `wxs/filters.wxs` | WXS view-thread scripts |

## See Also

- [App Lifecycle](04-app-lifecycle.md) — Detailed app.js walkthrough
- [EventBus Guide](05-eventbus-guide.md) — Complete state management API
- [API Layer](06-api-layer.md) — HTTP, auth broker, and native service details
- [Money Path](17-money-path.md) — The payment call and the invariants around it
