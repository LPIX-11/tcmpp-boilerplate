# Glossary

## Mini-Program Terms

| Term | Definition |
|------|-----------|
| **Mini-Program** | An app-within-an-app that runs inside a host (WeChat, TCMPP). Uses wx.* APIs. |
| **TCMPP** | Tencent Cloud Mini Program Platform — allows any app to host mini-programs. |
| **WXML** | WeiXin Markup Language — XML-based template language for mini-programs. |
| **WXSS** | WeiXin Style Sheets — CSS subset with `rpx` units for mini-programs. |
| **WXS** | WeiXin Script — ES5-only scripting that runs in the render thread. |
| **rpx** | Responsive pixel. 750rpx = screen width on any device. |
| **Page()** | Constructor function for creating a mini-program page. |
| **Component()** | Constructor function for creating a reusable component. |
| **Behavior()** | WeChat's mixin system for sharing code across pages/components. |
| **getApp()** | Returns the global app instance. Access `globalData` from any page. |
| **getCurrentPages()** | Returns the current page stack as an array. |
| **setData()** | The only way to update the UI. Sends data from JS thread to render thread. |
| **wx.request** | HTTP request API (equivalent to `fetch`). |
| **wx.navigateTo** | Push a new page onto the stack (max 10 pages). |
| **wx.redirectTo** | Replace the current page. |
| **wx.switchTab** | Switch to a tabBar page. |
| **wx.reLaunch** | Close all pages and open one. |
| **wx.navigateBack** | Pop pages from the stack. |
| **wx.invokeNativePlugin** | TCMPP-specific API for calling native host app functionality. |
| **wx.getUpdateManager** | API for checking and applying mini-program updates. |
| **wx.getStorageSync** | Synchronous local storage read (10 MB quota). |
| **wx.showToast** | Show a brief notification message. |
| **wx.showLoading** | Show a loading indicator with mask. |
| **tabBar** | Bottom tab navigation configured in `app.json`. |
| **Page stack** | The navigation history of pages (max 10 deep). |
| **Custom navigation** | `"navigationStyle": "custom"` removes the native nav bar. |
| **styleIsolation** | Controls how component styles interact with page styles. |
| **virtualHost** | Removes the custom element wrapper node from a component. |
| **multipleSlots** | Enables named slot support in a component. |

## Boilerplate-Specific Terms

| Term | Definition |
|------|-----------|
| **EventBus / Bus** | Singleton state management and event system. See [EventBus Guide](05-eventbus-guide.md). |
| **STATE_KEYS** | Constants defining EventBus state key names (defined in `app.js`). |
| **EVENTS** | Constants defining EventBus event names (defined in `app.js`). |
| **initPromise** | Promise stored in `globalData` that resolves when app initialization completes. |
| **Sculpt** | Declarative data transformation engine. See [JSON Sculpt Guide](07-json-sculpt-guide.md). |
| **@link.path** | Sculpt syntax for extracting a value from a JSON path. |
| **API module** | One file per backend resource (`utils/apis/<resource>.js`), a plain object of async functions: `withFixture` → `httpClient` → sculpt. `itemsAPI` in `utils/apis/index.js` is the example. |
| **Auth broker** | The Sonatel mini-app service that exchanges a one-time code (from the host, or from the sandbox broker itself when `config.DEV` is on) for an upstream token and base URL. The SDK runs the handshake (`openSession()`); no client secret ships. See [API Layer](06-api-layer.md). |
| **withFixture** | `withFixture(realFn, fixtureFn)`: mocks strictly opt-in (`config.USE_MOCKS`); a live failure throws, never serves fixture data. |
| **config.DEV** | Config switch (`utils/config.js`): the sandbox build. The session is opened with the sandbox broker, which also gives the one-time code; dev console on. `false` in production. |
| **config.SIMULATE** | Config switch: host plugins (user, payment, transfer, contacts, scanner) answer from the SDK's fixtures. Ignored unless `config.DEV` is on; refused against a production backend. |
| **Host SDK** | `@sonatel-os/maxit-mini-sdk`, vendored in `sdk/` as an obfuscated build; updated with `npx @sonatel-os/maxit-mini-sdk update`, never hand-edited. |
| **Host boundary** | `utils/apis/native.js`, the only file that calls the host SDK. Enforced by `utils/sdk-boundary.test.js`. |
| **HostError** | The error the SDK rejects with: `code` (`ERROR_CODES`), `hostMessage`, `uncertain`. |
| **HOST_STATUS** | Bus state `{code, hostMessage, refused, attempts}` saying why the host gave no user; null once an identity is known. |
| **rootStyle** | The string every page binds on its root view: measured safe-area insets + the theme tokens (`STATE_KEYS.ROOT_STYLE`). |
| **nativeService.pay** | The Orange Money merchant payment, one call (`utils/apis/native.js`). The checkout engine around it is app-specific and lives downstream. See [Money Path](17-money-path.md). |
| **paymentFailure** | `utils/payment/outcome.js`: what a failed payment means for the money (`cancelled`, `declined`, `not_sent`, `duplicate_lock`, `uncertain`). |
| **Pending order** | A debt record: money that left the wallet before the purchase was fulfilled. Written before the debit, removed only once fulfilled. Built downstream; the boilerplate reserves its storage key. |
| **Oracle (txn-verify)** | The verification service that says whether a debit happened: `DEBITED`, `NO_DEBIT` or `RETRY_LATER`. Unknown is never no. Its client is built downstream. |
| **Feature flag** | A remote switch read by `utils/services/flags.js`; fail-open (unknown or unreachable = on), opt-in through `config.FLAGS_URL`. |
| **Rolling code** | A QR payload `<code>.<mac>` that changes every 15 seconds so a screenshot dies at the next refresh. |
| **Telemetry** | TCMPP realtime cloud logs (`utils/telemetry.js`), readable by support; distinct from tracking (`wx.reportEvent` funnel counts). |
| **HttpClient** | HTTP client singleton with session tracking. |
| **nativeService** | The host calls, exported by `utils/apis/native.js`: `configureHost`, `getUserInfos`, `openSession`, `getContacts`, `scan`, `protectScreen`, `readDeeplink`, `pay`, `transfer`. |
| **loadingBehavior** | Built-in Behavior mixin for loading/error state. See [Behaviors Guide](11-behaviors-guide.md). |
| **createPageHelpers** | Factory function for automatic EventBus subscriptions. |
| **withLoading** | Method from loadingBehavior that wraps async ops with loading state. |
| **retryAsync** | Retry function with UI feedback for page-level operations. |
| **storage** | Safe wrapper around wx storage APIs. See [Storage Guide](13-storage-guide.md). |

## See Also

- [Mini-Program Concepts](01-mini-program-concepts.md) — Detailed explanations
- [Project Architecture](02-project-architecture.md) — How terms relate to each other
