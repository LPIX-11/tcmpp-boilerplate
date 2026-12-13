# Demo Page

**Route:** `pages/demo/index` (a tab; a deep link may land here with `?id=…`)

A component and utility showcase demonstrating the major boilerplate patterns.

## What It Demonstrates

### Build badge
- `config.DEV` / `config.SIMULATE` (`utils/config.js`) rendered as « DEV · plugins simulés », « DEV · plugins réels » or « PROD », so a DevTools walk says what is real

### Stepper Component
- Multi-step indicator with previous/next navigation
- `bind:change` event handling

### Button States
- Loading state with spinner (`isSubmitting`), disabled state, bottom sheet trigger

### EventBus (Helper Pattern)
- `createPageHelpers()` for automatic state sync
- `subscribe()` / `loadInitial()` / `unsubscribe()` lifecycle

### Scannable QR
- `qrSvgDataUri(code)` → one `<image>` (base64 SVG), three full-module eyes, quiet zone

### Formatters (JS)
- `formatXOF`, `formatCardDate` — French, hand-rolled, no Intl

### WXS Filters
- `<wxs>` import at top of WXML; live output of the view-thread filters

### Loading Behavior
- `loadingBehavior` mixin: `withLoading()` success and error paths

### Bottom Sheet Modal
- `app-modal` with `placement="bottom"`, header/content/footer slots

## Components Used

Registered in `index.json`:
- `app-nav-bar`, `app-button`, `app-modal`, `app-stepper`, `app-typography`, `app-card`

## See Also

- [Home Page](../index/README.md) — Shows the manual EventBus subscription pattern
- [Components Overview](../../docs/08-components-overview.md) — Full component catalog
- [Device & Security](../../docs/19-device-and-security.md) — QR, safe area, theme
- [WXS Filters Guide](../../docs/10-wxs-filters.md)
- [Behaviors Guide](../../docs/11-behaviors-guide.md)
