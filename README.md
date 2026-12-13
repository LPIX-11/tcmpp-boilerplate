<div align="center">

# 📱 TCMPP Boilerplate

**The foundation every Sonatel mini-program starts from.**
Clone it, fill one config file, open it in DevTools, build your app.

![TCMPP](https://img.shields.io/badge/TCMPP-2.2.4-07C160?style=for-the-badge)
![Host SDK](https://img.shields.io/badge/maxit--mini--sdk-0.3.0-FF7900?style=for-the-badge)
![JavaScript](https://img.shields.io/badge/JavaScript-ES2022-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![Tests](https://img.shields.io/badge/tests-vitest%204-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)
![Lint](https://img.shields.io/badge/lint-ESLint%209-4B32C3?style=for-the-badge&logo=eslint&logoColor=white)
![Format](https://img.shields.io/badge/format-Prettier%203-F7B93E?style=for-the-badge&logo=prettier&logoColor=black)

[Quick start](#-quick-start) · [The two switches](#-the-two-switches) · [What you get](#-what-you-get) · [Structure](#-project-structure) · [Docs](#-documentation)

</div>

---

A production-ready base for TCMPP (Tencent Cloud Mini Program Platform) mini-apps that run inside a Sonatel host app such as Max It. Every pattern in it was proven in a production mini-program first (ticketing, transit, tax declarations, eSIM) and brought back once it had earned its place.

> 🧭 **New to mini-programs?** Start with [Mini-Program Concepts](docs/01-mini-program-concepts.md), then come back here.

## 🚀 Quick start

| # | Step |
|---|------|
| 1 | Install [TCMPP Developer Tools](https://cloud.tencent.com/product/tcmpp) |
| 2 | Clone this repo |
| 3 | Copy `utils/config.example.js` to `utils/config.js` and fill the `APP_ID` Sonatel registered for your app (`config.js` is gitignored) |
| 4 | Set your `SASappid` in `project.config.json` |
| 5 | Open the folder in TCMPP DevTools: it compiles and renders |

The dev toolchain is optional for compiling and never ships:

```bash
yarn install
yarn test           # vitest, node env with a wx stub — runs on a fresh clone, no config.js needed
yarn lint           # 0 errors is the floor
yarn format:check
```

> 📦 Compiling needs no `node_modules`. `project.config.json`'s `packOptions.ignore` keeps every toolchain file out of the upload.

## 🎚️ The two switches

A build is a **config**, never an edited constant. Both switches live in `utils/config.js`, per environment, and are handed to the host SDK once at launch. The app keeps no dev logic of its own: every call, the login included, is made the same way in all three builds.

| Switch | What it does |
|--------|--------------|
| 🧪 `config.DEV` | **The sandbox.** The session is opened with the sandbox auth broker, and its one-time code is asked of that broker instead of the host. Also turns on the dev console (`log.debug`, the telemetry mirror, the deep-link toast). |
| 🎭 `config.SIMULATE` | **No host.** Host plugins (user, payment, transfer, contacts, scanner) answer from the SDK's fixtures. Ignored unless `DEV` is on, and refused against a production backend. |

| Where you are | `DEV` | `SIMULATE` | What answers |
|---------------|:-----:|:----------:|--------------|
| 🖥️ DevTools | ✅ | ✅ | Fixtures for the host, the real sandbox broker for the session |
| 📲 A test phone on the sandbox | ✅ | ❌ | The real host (real identity, real Orange Money), a sandbox session |
| 🟢 Production | ❌ | ❌ | The real host, the production broker |

> ⚠️ **Before any upload**, check that `DEV` and `SIMULATE` are `false` in the environment block you are shipping.

A third, separate switch covers **backend** calls: `config.USE_MOCKS`. Mocks are strictly opt-in. With it off, a failing live call surfaces as a real error, never as plausible fixture data.

## ✨ What you get

### 🔌 Host and identity

| | |
|---|---|
| **One host boundary** | The vendored fleet SDK (`sdk/`, `@sonatel-os/maxit-mini-sdk`) is called from `utils/apis/native.js` only. A test fails if any other file imports it. |
| **No login screen** | The host hands over the user: msisdn normalised to nine digits, name built from the parts that exist. |
| **A boot that never blocks** | A host that gives no user does not hold the app: the reason is published (`HOST_STATUS`) and the host is asked again with backoff. |
| **Auth broker** | No client secret in the app. One `session()` call: a one-time code becomes a token and an API base, cached, renewed before expiry. |

### 🌐 Network and data

| | |
|---|---|
| **HTTP client** | One response shape, problem-details messages, attribution headers, the server's clock, and one replay on a `401` with a fresh token. |
| **Feature flags** | Remote, fail-open, opt-in (`config.FLAGS_URL`). A page behavior injects them. |
| **JSON Sculpt** | Declarative mapping from the wire shape to the app's model. |
| **EventBus** | Cross-page state and events with middleware, replay and history. Listeners receive the value. |

### 💸 Money

| | |
|---|---|
| **Pay and transfer** | `nativeService.pay` and `nativeService.transfer`: the SDK builds the host request and asks the identical-transaction prompt through the app's own dialog. |
| **Reading a failure** | `paymentFailure(error)` says what happened to the money. *Unknown is never "not charged".* |
| **The merchant rail** | Which merchant a build pays into. A closed rail refuses to charge. |
| **The rules** | The six invariants every checkout engine must keep are in [Money Path](docs/17-money-path.md). The engines themselves (ledger, oracle, recovery) are app-specific and live in your app. |

```javascript
import { nativeService } from '../../utils/apis/native';
import { merchantCode } from '../../utils/payment/rail';
import { isDefinitelyUnpaid } from '../../utils/payment/outcome';

const code = merchantCode();
if (code === '0') return; // the rail is closed: nothing may be charged

try {
  const { txnid } = await nativeService.pay({
    amount: 2500, // XOF, never 0
    receiver: code,
    receiverName: 'Ma Boutique',
    orderId, // your one id, everywhere
    description: 'Pass journée',
  });
  await ordersAPI.confirm(orderId, { externalReference: txnid });
} catch (err) {
  if (!isDefinitelyUnpaid(err)) {
    return routeToResolution(orderId); // the debit MAY have happened: verify, never re-pay
  }
  // cancelled, declined or never sent: the customer was not debited
}
```

### 📱 Device

| | |
|---|---|
| **Safe area** | Measured insets and the host capsule's width, bound once on every page root. |
| **Screen guard** | Capture mask while a code shows, on both platforms, reference-counted. |
| **Deep links** | The SDK reads the link; the app owns the routing table. One-shot across resumes. |
| **Scanner** | Chained scans that survive a slow camera and a lost answer. |
| **Dialogs, pull to refresh, haptics** | One router for every alert, one way to answer a pull, one tap of the motor. |
| **QR and crypto** | A vendored encoder (up to 106 characters) drawn as one SVG image, SHA-256 / HMAC, rolling anti-screenshot codes. |

### 🎨 Interface

| | |
|---|---|
| **Theme** | One brand colour becomes `--bs-primary`, `-strong`, `-soft` and `-ink`, AA-checked. |
| **Components** | Button, card, modal, nav bar, tab bar, stepper, inputs, typography and more (`app-` prefix), plus a floating custom tab bar. |
| **Formatters** | French dates and XOF amounts, hand-rolled: TCMPP webviews do not carry the `fr` locale. |

### 🔭 Observability and tooling

| | |
|---|---|
| **Three channels** | `logger` (the only console boundary), `telemetry` (TCMPP realtime cloud logs), `tracking` (host funnel events). |
| **Toolchain** | Vitest with a `wx` stub, ESLint 9, Prettier, husky and lint-staged. Nothing in it ships. |

## 🧬 How the app boots

```
onLaunch
  │
  ├─ 1. configureHost()        the SDK gets the build's two switches
  ├─ 2. flags                  fire-and-forget: nothing waits on the flag service
  ├─ 3. host user              one attempt, 3 s at most
  │       ├─ answered ──► identity on every request ──► USER_LOADED
  │       └─ silent   ──► HOST_STATUS says why ──► retry 3 s … 30 s, the app stays usable
  └─ 4. deep link              read, published, routed once the app is up

first request ──► auth() ──► session with the broker ──► token cached and renewed
```

Pages await `getApp().globalData.initPromise` in `onLoad` before reading state, and bind `rootStyle` on their root view. The details are in [App Lifecycle](docs/04-app-lifecycle.md).

## 🧩 The host SDK

`sdk/` holds the published build of [`@sonatel-os/maxit-mini-sdk`](https://www.npmjs.com/package/@sonatel-os/maxit-mini-sdk). It is one obfuscated file, verified by hash when installed.

```bash
npx @sonatel-os/maxit-mini-sdk update     # install or upgrade sdk/
npx @sonatel-os/maxit-mini-sdk version    # what is installed here
```

| ✅ Do | ❌ Don't |
|-------|---------|
| Call the host through `utils/apis/native.js` | Import `sdk/` from a page, a component or a service |
| Add a plugin the SDK does not wrap yet in `native.js`, through its raw door | Call `wx.invokeNativePlugin` yourself |
| Upgrade with the command above | Edit `sdk/index.js` by hand: a fix belongs in the SDK's repo |

## 🗂️ Project structure

```
tcmpp-boilerplate/
├── app.js                    # Boot: SDK config → flags → host user (never blocking) → deep links
├── app.json                  # Routes, custom tab bar, window config, permissions
├── app.wxss                  # Design tokens (--bs-*) + Bootstrap-derived utilities
├── project.config.json       # TCMPP DevTools settings + packOptions.ignore
├── custom-tab-bar/           # The floating tab pill (brand colour from the Bus)
│
├── pages/
│   ├── index/                # Home: initPromise, rootStyle, EventBus, deep-link line
│   └── demo/                 # Components, QR, formatters, WXS, Behavior
│
├── components/ui/            # app-button, app-modal, app-nav-bar, app-stepper…
│
├── sdk/                      # Vendored host SDK (obfuscated build, never hand-edited)
│
├── utils/
│   ├── apis/                 # http · auth (session cache) · native (the ONLY caller of sdk/) · fallback · index
│   ├── services/             # flags · host-identity · clock · deeplink · screen-guard · rolling-code
│   ├── payment/              # rail (merchant code, simulation guard) · outcome (what a failure means)
│   ├── qr/                   # encoder · render model · dots view · SVG image
│   ├── crypto/               # sha256 + HMAC (no WebCrypto in the runtime)
│   ├── event/                # EventBus (shared across the fleet: do not fork)
│   ├── json-sculpt/          # Transformation engine (shared across the fleet: do not fork)
│   ├── helpers/              # identity · msisdn · scan · pull-refresh · haptic · page · navigation
│   ├── formatters/           # date (FR) · money (XOF)
│   ├── behaviors/            # loadingBehavior · flagsBehavior
│   ├── mappers/              # Sculpt schemas
│   ├── fixtures/             # Wire-shaped fixtures (USE_MOCKS only)
│   ├── constants/            # keys, headers, payment, analytics, dev fixtures
│   ├── dialog.js             # appDialog / confirmDialog: every alert and confirmation
│   ├── logger.js             # createLogger(tag): the only place console.* is called
│   ├── telemetry.js          # TCMPP realtime logs
│   ├── tracking.js           # wx.reportEvent funnel
│   ├── theme.js              # one colour → --bs-primary tokens
│   ├── safe-area.js          # measured insets + host capsule width
│   ├── fonts.js              # global font faces, never blocking
│   ├── storage.js            # safe wx storage wrapper
│   ├── config.example.js     # committed shape of the gitignored config.js
│   └── wxs/                  # view-thread filters
│
├── types/ · typings/         # JSDoc types, WeChat API definitions
└── docs/                     # 19 guides
```

## 📚 Documentation

### 🎓 Learning path

| Step | Topic | Guide |
|:----:|-------|-------|
| 1 | Mini-program fundamentals | [Mini-Program Concepts](docs/01-mini-program-concepts.md) |
| 2 | How this project is structured | [Project Architecture](docs/02-project-architecture.md) |
| 3 | Setup and first run | [Getting Started](docs/03-getting-started.md) |
| 4 | `app.js` in depth | [App Lifecycle](docs/04-app-lifecycle.md) |
| 5 | State management | [EventBus Guide](docs/05-eventbus-guide.md) |
| 6 | Calling the backend and the host | [API Layer](docs/06-api-layer.md) |
| 7 | Data transformation | [JSON Sculpt Guide](docs/07-json-sculpt-guide.md) |
| 8 | Taking money safely | [Money Path](docs/17-money-path.md) |
| 9 | Logs, telemetry, analytics | [Observability](docs/18-observability.md) |
| 10 | Notch, capture, deep links, QR | [Device & Security](docs/19-device-and-security.md) |
| 11 | Common tasks | [Recipes](docs/14-recipes.md) |
| 12 | When things go wrong | [Troubleshooting](docs/15-troubleshooting.md) |

### 📖 Every guide

| Area | Guides |
|------|--------|
| 🧱 **Foundations** | [Mini-Program Concepts](docs/01-mini-program-concepts.md) · [Project Architecture](docs/02-project-architecture.md) · [Getting Started](docs/03-getting-started.md) · [App Lifecycle](docs/04-app-lifecycle.md) |
| 🔄 **Data** | [EventBus](docs/05-eventbus-guide.md) · [API Layer](docs/06-api-layer.md) · [JSON Sculpt](docs/07-json-sculpt-guide.md) · [Storage](docs/13-storage-guide.md) |
| 🎨 **Interface** | [Components](docs/08-components-overview.md) · [Styling](docs/09-styling-guide.md) · [WXS Filters](docs/10-wxs-filters.md) · [Behaviors](docs/11-behaviors-guide.md) · [Navigation](docs/12-navigation-guide.md) |
| 💸 **Money and device** | [Money Path](docs/17-money-path.md) · [Device & Security](docs/19-device-and-security.md) · [Observability](docs/18-observability.md) |
| 🧰 **Reference** | [Recipes](docs/14-recipes.md) · [Troubleshooting](docs/15-troubleshooting.md) · [Glossary](docs/16-glossary.md) · [Contributing](CONTRIBUTING.md) |

## 🛠️ Tech stack

| Item | Value |
|------|-------|
| TCMPP SDK | 2.2.4 |
| Host SDK | `@sonatel-os/maxit-mini-sdk`, vendored in `sdk/` (version in `sdk/VERSION`) |
| JavaScript | ES2022 modules (ES2015 target in DevTools) |
| CSS | Bootstrap-derived utilities + `--bs-*` tokens |
| State | Custom EventBus |
| Data | JSON Sculpt |
| Tests | Vitest 4 (node, `wx` stub) |
| Lint / format | ESLint 9 flat config · Prettier 3 (never on WXML) |

## 🚢 Deploy

Upload from TCMPP DevTools against the target SAS appid. Before any upload:

- [ ] `utils/config.js` points at the environment you mean. `production` serves real customers and every write is customer-facing.
- [ ] `DEV` and `SIMULATE` are `false` in that environment's block.
- [ ] `yarn test` and `yarn lint` are green.
