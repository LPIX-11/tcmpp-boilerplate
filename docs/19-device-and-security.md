# Device & Security

The things a mini-program only discovers on a real phone: the notch, the host's capsule, screenshots, deep links, scanners, a host that gives no user. All measured, none guessed.

## Safe area — `utils/safe-area.js`

`app.json` sets `navigationStyle: "custom"`, so pages paint from the very top of the screen. The DevTools simulator reports a tidy status bar and no gesture inset; real phones do not.

- `safeAreaMetrics()` → `{top, bottom}` px, read from the runtime (`statusBarHeight`, `safeArea`), clamped to sane values.
- `topbarRightInset()` → px the host's « … » / « X » capsule takes on the right of a top bar (`getMenuButtonBoundingClientRect`), so nothing a bar puts there lands under it.
- `safeAreaStyle()` → `--safe-top: 54px; --safe-bottom: 34px; --topbar-right: 103px;`

`app.js` publishes `safeAreaStyle() + buildThemeStyle(colour)` as `STATE_KEYS.ROOT_STYLE`; every page binds it on its root view:

```xml
<view class="page" style="{{ rootStyle }}">…</view>
```

`app-nav-bar` uses both readings itself. **Components with style isolation cannot read a page's CSS variables** — `custom-tab-bar` measures its own bottom inset for that reason.

## Theme — `utils/theme.js`

One brand colour → four tokens the whole component library reads:

```javascript
buildThemeStyle('#007A3D');
// "--bs-primary: #007A3D; --bs-primary-strong: #005129; --bs-primary-soft: rgba(0,122,61,0.08); --bs-primary-ink: #007a3d;"
```

- `-strong` is the pressed state (L-8%), `-soft` a wash, `-ink` the colour darkened until it clears WCAG AA as **text on white** (a pale gold floods a button legibly but fails as a word).
- `contrastOnBrand(hex)` / `passesBrandContrast(hex)`: white-on-colour contrast; the app only warns, never refuses a colour an operator saved.
- `inkOnBrand(hex)`: `#ffffff` or a dark ink — for components that inline the brand colour (the tab bar's active pill).

A white-label app calls `getApp().publishRootStyle(tenant.primaryColor)` once the tenant resolves.

## Custom tab bar — `custom-tab-bar/`

A floating pill; the active tab takes the brand colour from the Bus. `app.json`'s `tabBar.list` must hold every tab page (`switchTab` refuses an unlisted page), but THIS component decides what is painted, so a role-gated tab can appear at runtime with no reLaunch. `hidden: true` slides it off while a page owns the whole screen (a scanner, a takeover).

## Screen guard — `utils/services/screen-guard.js`

The code a customer paid for must not survive as a picture. `guardScreen(this)` when a code is painted, `releaseScreen(this)` when it leaves; reference-counted across pages.

The mask itself is one call on both platforms, `nativeService.protectScreen(on)` (the SDK picks the mechanism):

- Android: `setVisualEffectOnCapture('hidden')` (FLAG_SECURE: screenshots, recordings, switcher thumbnail all black).
- iOS: the host's `block_screen` plugin (host-wide, so it is lifted too).
- Both: a black overlay (`screenGuard` in the page data — add `<view wx:if="{{screenGuard}}" class="guard"/>`) during a recording and in the app switcher. A screenshot on iOS is reported after the frame, so the overlay there is a short flash that says "seen": no dialog, no text.

Every capture is telemetered under `SECURITY`, as is each mask posed or lifted (accepted or refused, with the platform). The mask is never simulated.

## Deep links — `utils/services/deeplink.js`

The host opens the MP from `https://<host>/miniapps/<appId>??page=detail&id=42` and keeps what follows. There are two doors: the host API `getDeeplinkParams` — **one-shot**, the host clears its copy on read — and the launch / show options.

**Reading is the SDK's job**, reached through `nativeService.readDeeplink(options)`: both doors merged, every shape seen (`??`, the slash form, a glued id, JSON), lower-cased keys, and a one-shot of its own across `onShow` repeats (the same options on a resume answer `null`; a new link resolves). `app.js#handleEntry` calls it, re-reads patiently after boot on a cold launch, treats the same link read twice within 10 s as one tap, publishes `STATE_KEYS.ENTRY_PARAMS`, logs the params **masked** (phone numbers), and keeps the last set in storage. See [App Lifecycle](04-app-lifecycle.md#deep-links--handleentry).

**Routing is the app's**, and is all that `deeplink.js` holds:

| Export | Does |
|--------|------|
| `ENTRY_ALIASES` | the keys the router understands, by meaning: `id` (`id`, `identifiant`, `ref`, `reference`, `code`), `page` (`page`, `tab`, `ecran`, `screen`), `quantity` (`qty`, `quantity`, `nb`, `nombre`, `quantite`) |
| `entryValue(params, meaning, aliases?)` | the first alias present, by meaning |
| `quantityOf(value, max = 10)` | an integer 1..max, else `null` |
| `routeForEntry(params, routes)` | an `id` → `routes.detail(id, params)`; a named `page` → its row in `routes.pages`; anything else → `null` |
| `maskedEntry(params)` · `describeEntry(params)` | the params with phone numbers masked, for a log; the one-line QA string the dev toast shows |

```javascript
const ENTRY_ROUTES = {
  pages: { home: { method: 'switchTab', url: '/pages/index/index' } },
  detail: (id) => ({ method: 'navigateTo', url: `/pages/detail/index?id=${encodeURIComponent(id)}` }),
};
```

Two rules: the params are **data, never identity nor price** (a `msisdn` does not replace the host's user, a `montant` never prices anything), and unknown keys are kept and logged so a new link shape is visible on the phone before anyone touches the code.

## Scanner — `utils/helpers/scan.js`

`scanTicket({cameraOnly})` never rejects: a failure is an outcome, so a page can say what to do next. It resolves `{outcome, code, errMsg, albumAllowed}` with `outcome` one of `SCAN_OUTCOME`: `read`, `cancelled`, `denied`, `failed`, `busy`. Camera-only by default; if the host refuses that variant, the SDK retries with the album allowed and says so (`albumAllowed`). `outcomeOf(err)` maps a `HostError` code to an outcome.

Chained scans (a gate agent scans hundreds of times) follow four rules, all inside the helper:

1. **One scanner at a time**, app-wide: a second call while one is open answers `busy` at once and opens nothing.
2. **A breath between two openings** (400 ms): the call waits, it never fails for having been asked too soon.
3. **A scanner that could not open is tried once more** after 700 ms — except when the runtime has no scanner at all.
4. **A lost answer frees the screen**: some hosts close the scanner without calling back. The page reports its `onHide` / `onShow` through `scanLifecycle.pageHidden()` / `pageShown()`; back on screen with no answer after 2.5 s, the scan is given up as `cancelled`.

```javascript
import { scanTicket, scanLifecycle, SCAN_OUTCOME } from '../../utils/helpers/scan';

Page({
  onHide() { scanLifecycle.pageHidden(); },
  onShow() { scanLifecycle.pageShown(); },
  async handleScan() {
    const { outcome, code } = await scanTicket();
    if (outcome === SCAN_OUTCOME.READ) { /* … */ }
  },
});
```

`scanLifecycle.scannerOwnsScreen()` tells a page whether a hide or a show happening now is the scanner's doing rather than the user leaving.

## Dialogs — `utils/dialog.js`

`appDialog(opts)` is the single entry point of every alert and confirmation; it resolves `true` on confirm and never rejects. A page that declares a dialog component with `id="app-dialog"` (whose `show(opts)` resolves true on confirm) gets it; any other page gets `wx.showModal`, so a customer is never left without an answer because a page forgot a registration. The boilerplate ships no such component: until an app adds one, every dialog is the system modal. A page that drives its own loading overlay through data (`_loaderVisible`, `_loaderMessage`, counted in `_loaderGeneration`) has it paused while the dialog is open.

`confirmDialog(message)` is the yes/no form (« Continuer » / « Annuler »). `app.js` hands it to the SDK (`configureHost({ confirm: confirmDialog })`), so the host's « transaction identique — continuer ? » prompt is asked the same way.

## Pull to refresh and haptics — `utils/helpers/pull-refresh.js`, `haptic.js`

`pullRefresh(page, reload, {blocked})` is the one way a page answers `onPullDownRefresh`: the spinner always stops (when the reload ends, fails, or hangs past 10 s), stays up at least 400 ms, a second pull while one runs only stops its own spinner, and a `blocked` page (a payment in progress) is not reloaded. It resolves `true` when the reload ran.

`haptic(type = 'light')` is one tap of the motor (`light`, `medium`, `heavy`); it never throws, and a host without `wx.vibrateShort` is silent.

## QR — `utils/qr/`

A vendored encoder (byte mode, ECC M, versions 1–6: 14 / 26 / 42 / 62 / 84 / **106** chars; the smallest version that fits is picked), verified module-for-module against a reference implementation. Two renderers draw the same geometry:

- `qrSvgDataUri(payload, {ink, shape, eye})` → one `<image src>` (base64 SVG; the device needs base64, never percent-encoding). Cheap to repaint every few seconds. A dense payload (more than 42 characters, `DENSE_FROM`) is drawn in square modules whatever the `shape`.
- `qrViewModel(payload, accent)` → percent-positioned WXML dots + three full-module eyes, the fallback when the image fails to load.

Keep a quiet zone (padding) around the code and never restyle the eyes with a CSS border: scanners lock onto full-module finder patterns.

## Rolling codes — `utils/services/rolling-code.js` + `utils/crypto/sha256.js`

When both ends of a scan are the same mini-program (the holder's pass and the agent's scanner), the QR carries `<code>.<mac>`: a truncated HMAC-SHA256 over the code and the current 15-second window, keyed by a secret, a scope and the **day**. A screenshot dies at the next refresh; a pass produces no valid code before its day. `verifyScan` answers `fresh` / `stale` / `bad` / `static`. Both clocks should be `serverNow()` (`utils/services/clock.js`): the offset comes from the gateway's `Date` header (`noteServerDate`, fed by `httpClient`), or, finer than the header's one-second resolution, from an instant the server stated in a response body (`noteServerInstant(iso)`), which outranks the header for ten minutes.

Threat model, honestly: the key ships in the bundle (`ROLLING_CONFIG.ROLLING_KEY`, rotate per release or let a backend serve one through `secretOf`). It defeats the screenshot shared on WhatsApp, not a reverse engineer.

## Identity — `utils/helpers/identity.js`, `msisdn.js`

The host hands the msisdn as the subscriber registered it (`+221 77…`, spaces) and the name as two free fields. The SDK normalises both where the host hands them over (`nativeService.getUserInfos()`: nine digits, name from the parts that exist). What stays in the app:

- `identity.js` — `customerNameOf(name, max = CUSTOMER_NAME_MAX)` bounds a name for a backend (trimmed, cut on a word boundary at 50 characters, `CUSTOMER_NAME_FALLBACK` « Client » when empty). Apply it on any backend-bound call.
- `msisdn.js` — `normaliseMsisdn` and `isSenegalMobile`, re-exported from the SDK so the fleet has one copy of the rule (the one allowed SDK import outside `utils/apis/native.js`), and `maskMsisdn` (`77•••••71`) for a screen.

When the host gives no user, `utils/services/host-identity.js` keeps the reason (`hostMissOf`, `isHostRefusal`), paces the retries (`retryDelayMs`: 3 s doubling to 30 s) and picks the misses worth a telemetry record (`shouldReport`). See [App Lifecycle](04-app-lifecycle.md#the-host-user).

## See Also

- [App Lifecycle](04-app-lifecycle.md) — where `ROOT_STYLE` and `handleEntry` live
- [Money Path](17-money-path.md) — what the rolling code protects
