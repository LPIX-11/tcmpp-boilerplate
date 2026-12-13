# Helpers

Helpers for identity, scanning, pull-to-refresh, haptics, pages and navigation.

## Identity (`identity.js`, `msisdn.js`)

| Function | Purpose |
|----------|---------|
| `customerNameOf(name, max?)` | A name as a backend accepts it: trimmed, bounded on a word, never empty (« Client »). With `CUSTOMER_NAME_MAX` (50) and `CUSTOMER_NAME_FALLBACK`, all that `identity.js` holds |
| `normaliseMsisdn(raw)` | Strips `+221`, `221`, `00221`, spaces, dots, dashes → nine digits |
| `isSenegalMobile(digits)` | Nine digits starting with 7 |
| `maskMsisdn(msisdn)` | `77•••••71` for a screen; `''` when too short to be a number |

The host's user is normalised by the SDK (`nativeService.getUserInfos()`), not here. `normaliseMsisdn` and `isSenegalMobile` are re-exported from the SDK so the fleet has one copy of the rule: `msisdn.js` is the one file besides `utils/apis/native.js` allowed to import `sdk/`.

## Scan (`scan.js`)

| Function | Purpose |
|----------|---------|
| `scanTicket({cameraOnly})` | The host scanner (`nativeService.scan`) that never rejects: `{outcome, code, errMsg, albumAllowed}` |
| `SCAN_OUTCOME` | `read` / `cancelled` / `denied` / `failed` / `busy` |
| `outcomeOf(err)` | A `HostError` code → `cancelled` / `denied` / `failed` |
| `scanLifecycle` | `pageHidden()`, `pageShown()`, `scannerOwnsScreen()`: the page reports its `onHide` / `onShow` so a lost answer is noticed |
| `resetScanState()` | Forget every scan (tests) |

Chained scans: one scanner at a time app-wide (a second call answers `busy`), a 400 ms breath between two openings, one retry after 700 ms for a scanner that could not open, and a scan with no answer 2.5 s after the page is back on screen is given up as `cancelled`.

## Pull to refresh (`pull-refresh.js`) and haptics (`haptic.js`)

| Function | Purpose |
|----------|---------|
| `pullRefresh(page, reload, {blocked}?)` | The one way a page answers `onPullDownRefresh`: the spinner always stops (end, failure, or 10 s), shows at least 400 ms; a second pull or a `blocked` page (a payment in progress) reloads nothing. Resolves `true` when the reload ran |
| `haptic(type?)` | One tap of the motor (`light` / `medium` / `heavy`); never throws |

## Page Helpers (`page.js`)

| Function | Purpose |
|----------|---------|
| `showToast(message, type?)` | Show toast notification (`'success'`, `'error'`, `'none'`) |
| `showLoading(message?)` | Show loading indicator with mask |
| `hideLoading()` | Hide loading indicator |
| `createPageHelpers(page, bindings)` | Auto-subscribe page data to EventBus state |
| `retryAsync(fn, options?)` | Retry async operation with backoff and UI feedback |

## Navigation Helpers (`navigation.js`)

| Function | Purpose |
|----------|---------|
| `navigateTo(url)` | Push page (auto-fallback at 10-page limit) |
| `redirectTo(url)` | Replace current page |
| `switchTab(url)` | Switch to tab page |
| `reLaunch(url)` | Close all, open one |
| `navigateBack(delta?)` | Go back (auto-fallback to home if stack empty) |
| `getStackInfo()` | Returns `{ depth, current, canGoBack }` |

## See Also

- [Navigation Guide](../../docs/12-navigation-guide.md) — Full navigation documentation
- [Device & Security](../../docs/19-device-and-security.md) — identity, scanning, pull-to-refresh in context
