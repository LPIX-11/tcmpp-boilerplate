# Home Page

**Route:** `pages/index/index` (a tab)

The entry page of the application. Demonstrates core boilerplate patterns.

## What It Demonstrates

1. **rootStyle binding** — `style="{{ rootStyle }}"` on the root view: safe-area insets + theme, bound before boot completes and followed on change
2. **initPromise pattern** — `await app.globalData.initPromise` in `onLoad()`
3. **Manual EventBus subscription** — Direct `Bus.onState()` (the listener receives the value) with cleanup in `onUnload()`
4. **Deep-link params** — the `entry.params` state rendered as one masked line
5. **Component usage** — Nav bar, button, modal, typography, card
6. **Navigation** — `wx.switchTab` to the demo tab

## Data Flow

```
onLoad()
  └─► setData({ rootStyle: Bus.getState(ROOT_STYLE) }) · Bus.onState(ROOT_STYLE, …)
  └─► await initPromise
  └─► Bus.getState(USER_DATA) → setData({ userName })
  └─► Bus.getState(ENTRY_PARAMS) → describeEntry → setData({ entryLine })
  └─► Bus.onState(USER_DATA, (value) => …) → live updates
onUnload()
  └─► unsubscribe from EventBus
```

## Components Used

Registered in `index.json`:
- `app-nav-bar` — Custom navigation bar (measured insets, host-capsule room)
- `app-button` — Action buttons
- `app-modal` — Dialog overlay
- `app-typography` — Styled text
- `app-card` — Content container

`.page__body` keeps room at the bottom for the floating custom tab bar.

## See Also

- [Demo Page](../demo/README.md) — Shows the helper-based subscription pattern
- [App Lifecycle](../../docs/04-app-lifecycle.md) — initPromise and ROOT_STYLE
- [EventBus Guide](../../docs/05-eventbus-guide.md) — Subscription patterns
