# Custom Tab Bar

The runtime renders this component on every tab page (`app.json` → `tabBar.custom: true`). A floating pill, centred, that hugs its items; the active tab takes the brand colour.

- **Tabs** are the `TABS` constant in `index.js`. Every `pagePath` must also be in `app.json`'s `tabBar.list` (`switchTab` refuses an unlisted page), but this list decides what is painted: a role-gated tab can appear at runtime through `setData({list})`, with no reLaunch.
- **Brand colour** comes from the Bus (`root.style` carries `--bs-primary`), because component style isolation keeps a page's CSS variables out of this subtree. The label ink is `inkOnBrand(colour)`.
- **Bottom inset** is measured here (`safeAreaMetrics().bottom`) for the same reason.
- **`hidden: true`** slides the bar below the screen while a page owns it (a scanner, a takeover). Never `wx.hideTabBar` with a custom bar.
- **Icons** are inline SVG masks (`.icon--home`, `.icon--grid`, `.icon--scan`); add one class per new icon.

Pages leave room for it: `.page__body { padding-bottom: calc(180rpx + var(--safe-bottom, 0px)); }`.
