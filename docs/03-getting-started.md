# Getting Started

## Prerequisites

| Tool | Purpose |
|------|---------|
| [TCMPP Developer Tools](https://cloud.tencent.com/product/tcmpp) | IDE, simulator, debugger |
| Node 20+ and Yarn 1 | The dev toolchain (tests, lint, hooks) — not needed to compile |
| Git | Version control |
| A code editor (VS Code recommended) | Editing (DevTools editor works too) |

## Setup

```bash
git clone <repository-url>
cd tcmpp-boilerplate
cp utils/config.example.js utils/config.js   # gitignored; fill APP_ID
yarn install                                  # toolchain + husky pre-commit hook
yarn test && yarn lint
```

`yarn test` does not need `utils/config.js`: the suites run against `vitest.env.js`, aliased in its place by `vitest.config.js`.

Open TCMPP Developer Tools → Import Project → Select the folder. The project compiles automatically: a home tab and a demo tab, with a floating tab bar.

Compiling needs no `node_modules`; `project.config.json`'s `packOptions.ignore` keeps every toolchain file out of the upload.

## Project Configuration

### project.config.json

| Setting | Value | What It Does |
|---------|-------|-------------|
| `es6` | `true` | Transpiles ES2015+ to ES5 for compatibility |
| `nodeModules` | `true` | Enables npm package support |
| `minified` | `true` | Minifies output for smaller builds |
| `uploadWithSourceMap` | `true` | Includes source maps for debugging |
| `urlCheck` | `false` | Disables domain whitelist check (dev only) |
| `TCMPPLibVersion` | `2.2.4` | TCMPP SDK version |
| `SASappid` | `mp1vl29c7w1xcmbo` | **Change this** to the SAS appid Sonatel issued (DevTools/upload identity, distinct from the broker `APP_ID`) |
| `packOptions.ignore` | toolchain files | What never ships. Extend it when you add a tool file. |

### utils/config.js — Environment Configuration (gitignored)

```javascript
const ENV = 'sandbox'; // 'sandbox' | 'production'

const CONFIG = {
  sandbox: {
    DEV: true,                                // the sandbox broker; the one-time code comes from it, not the host
    SIMULATE: false,                          // true → host plugins answer from SDK fixtures (DevTools); DEV only
    USE_MOCKS: false,                         // true → withFixture serves fixtures, no network
    APP_ID: '<sandbox-broker-app-id>',        // your registration with the auth broker
    GATEWAY_URL: '',                          // '' = the SDK knows the broker; set only to override its address
    MERCHANT_CODE: '',                        // fallback; the broker may serve it with the session
    API_URL_OVERRIDE: '',                     // '' = trust the broker's baseUrl
    FLAGS_URL: '',                            // '' = no flag service: nothing requested, every feature on
    ASSETS_URL: '…',
    BASE_URL: '…',                            // pre-auth default only
  },
  production: { DEV: false, SIMULATE: false, … },
};
```

**First thing to do:** fill `APP_ID` with the value Sonatel registered for your app. Without it every live call fails at authentication, deliberately. Keep `config.js` and `config.example.js` in sync whenever a key is added (and `vitest.env.js`, which the tests read instead).

### The two switches of a build

`config.DEV` and `config.SIMULATE` live in the config, per environment, and nowhere else. They are handed to the SDK once at launch (`utils/apis/native.js#configureHost`):

| Build | Switches | What answers |
|-------|----------|--------------|
| DevTools | `config.DEV` + `config.SIMULATE` | No host: plugins answer from fixtures (the dev persona and contact book are `DEV_FALLBACK` in constants); the session is opened with the sandbox broker |
| A test phone on the sandbox | `config.DEV` | The real host for every plugin; the sandbox broker gives the one-time code |
| Production | neither | The real host, the production broker |

`config.SIMULATE` is ignored unless `config.DEV` is on, and refused against a production backend (`utils/payment/rail.js#simulationAllowed`): a simulated payment confirmed on a live backend is a sale nobody paid.

### utils/constants/index.js

Set `STORAGE_PREFIX`, `PAYMENT_CONFIG` (merchant name, order prefix) and `ANALYTICS_PREFIX` for your app.

### sdk/ — the host SDK

`sdk/` holds the vendored `@sonatel-os/maxit-mini-sdk` (its version is in `sdk/VERSION`). It is a published, obfuscated build: never edit it, update it with `npx @sonatel-os/maxit-mini-sdk update`. App code reaches it only through `utils/apis/native.js`.

## First Changes

### 1. Change the app title and tabs

Edit `app.json` (`window.navigationBarTitleText`, `tabBar.list`) and `custom-tab-bar/index.js` (`TABS`).

### 2. Point the API module at your backend

Copy `utils/apis/index.js` to `utils/apis/<resource>.js`, replace the endpoints, write a sculpt schema in `utils/mappers/`, and a wire-shaped fixture in `utils/fixtures/`.

### 3. Wire the money path, if you sell anything

Follow [Money Path](17-money-path.md): the debit is `nativeService.pay(order)`, a failure is read with `utils/payment/outcome.js`, and the engine around it (debt ledger, verification oracle, recovery at launch) is yours to build against the invariants listed there.

### 4. Add a new page

See [Recipes: Adding a New Page](14-recipes.md#adding-a-new-page) for the step-by-step template.

## Development Workflow

1. **Edit files** in VS Code or TCMPP DevTools
2. **DevTools auto-reloads** on save (hot refresh, not hot module replacement)
3. **Console output** appears in the DevTools Console panel (`log.debug` is dev-only; warnings also go to telemetry)
4. **Storage panel** shows the last deep link (`app_entry_last`), the clock offset (`app_clock_offset`) and the last flag blob (`app_feature_flags`)
5. **Remote debugging** is enabled (`remoteDebugLogEnable: true`)
6. **Before committing**: `yarn test` (the hook runs lint-staged only)

### DevTools Tips

- **Compile button** (Ctrl/Cmd + B): Force recompile
- **Preview button**: Generate QR code for real device testing — the only way to see the notch, the capsule and the gesture bar for real
- **Compile condition** with a `query`: the way to test a deep link (`page=demo&id=42`) in the simulator, since there is no host there (the SDK reads the launch options as well as the host's one-shot params)
- **Network panel**: Inspect all wx.request calls (the SDK's broker calls included)

## See Also

- [Mini-Program Concepts](01-mini-program-concepts.md) — If you're new to mini-programs
- [Project Architecture](02-project-architecture.md) — Understand how the pieces connect
- [Recipes](14-recipes.md) — Step-by-step tasks
