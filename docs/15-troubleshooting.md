# Troubleshooting

## Common Errors

### "navigateTo fail page limit exceeded"

**Cause:** The page stack has 10 pages (maximum).
**Fix:** Use `redirectTo` instead, or use the navigation helpers from `utils/helpers/navigation.js` which handle this automatically.

### "Component not found"

**Cause:** Component not registered in the page's `index.json`.
**Fix:** Add to `usingComponents`:
```json
{
  "usingComponents": {
    "app-button": "/components/ui/button/index"
  }
}
```

### "Page not found"

**Cause:** Page not registered in `app.json`.
**Fix:** Add to the `pages` array in `app.json`. The `onPageNotFound` handler in `app.js` redirects to home as a fallback.

### Page loads blank / data is undefined

**Cause:** Page reads state before app initialization completes.
**Fix:** Always await `initPromise`:
```javascript
async onLoad() {
  await app.globalData.initPromise;  // Don't forget this!
  const data = Bus.getState(STATE_KEYS.USER_DATA);
}
```

### EventBus subscription doesn't fire

**Cause:** Using the wrong state key, or subscribing after the state was already set.
**Fix:**
1. Check the exact state key string matches `STATE_KEYS`
2. Call `loadInitial()` after `subscribe()` to read current values
3. Enable debug: `Bus.setDebug(true)`

### "wx.getStorageSync" throws

**Cause:** Storage quota exceeded or corrupted data.
**Fix:** Use the `storage` wrapper from `utils/storage.js` instead of raw `wx.getStorageSync`.

### Style classes not working in component

**Cause:** Component style isolation blocks page styles.
**Fix:** Add `@import '/app.wxss';` at the top of the component's `.wxss` file, or set `styleIsolation: 'apply-shared'` in the component options.

### WXS filter returns undefined

**Cause:** Using ES6 syntax in WXS, or passing wrong data type.
**Fix:** WXS is ES5 only. Check: no arrow functions, no `let`/`const`, no template literals. Use `getDate()` instead of `new Date()`.

### Every API call fails at authentication

The broker refused the session (`openSession()` rejects a `HostError`: `INVALID` with no `APP_ID`, `REFUSED`, `UNAVAILABLE` / `TIMEOUT`). `config.APP_ID` is still a placeholder or not registered for this environment, `config.DEV` does not match the environment the id was registered in (it picks the sandbox or the production broker), or a non-empty `config.GATEWAY_URL` overrides the broker's address wrongly. Check `utils/config.js` (copied from `config.example.js`), the Network panel for the broker's answer, and the `native` log lines. With `config.DEV` on and `config.SIMULATE` off on a device, the one-time code comes from the sandbox broker; with `config.DEV` off it comes from the host, so a production build in DevTools cannot open a session. This is deliberate: no fixture data is served on an auth failure.

### The home shows no user / `USER_NOT_FOUND`

The host gave no user within 3 s. The boot does not block: `STATE_KEYS.HOST_STATUS` says why (`{ code, hostMessage, refused, attempts }`) and `app.js#watchIdentity` asks again, backing off from 3 s to 30 s, then emits `USER_LOADED`. In DevTools there is no host: set `config.DEV` and `config.SIMULATE` to get the fixture user. On a device, look for the `BOOT` telemetry line « Hôte : utilisateur indisponible », which carries the host's words and the host app's version. There is no placeholder identity in a dev build, on purpose.

### A call fails with 401 once, then works

Expected: the gateway refused the token, `httpClient` dropped it and replayed the call once on a fresh one. Two 401 in a row are surfaced.

### Fixtures appear instead of live data

`config.USE_MOCKS` is `true`. Mocks are opt-in and never a fallback; set it to `false`.

### The payment sheet never opens / a fake txnid comes back

`config.DEV && config.SIMULATE` makes the SDK answer for the host from fixtures (txnid `MP-DEV-…`). Set `config.SIMULATE` to `false` to run the real host flows on a device (a merchant code is then required).

### `config.SIMULATE` is on but the host is still called

The simulation is refused when `config.DEV` is off, and against a production backend (`utils/payment/rail.js#isProductionBackend`: an `API_URL_OVERRIDE` or `GATEWAY_URL` on the production domain); the `native` log says « simulation refused ». On production the host pays for real whatever the switch says.

### `merchantCode()` returns `'0'`

The rail is closed: no merchant code from the broker session, none in `config.js`, and `PAYMENT_CONFIG.MERCHANT_CODE` is `0` by design. Refuse to charge, and get the merchant code from Sonatel; never hand-edit the baked value.

### The suite fails on « the SDK boundary »

A file other than `utils/apis/native.js` imports `sdk/`. Import `nativeService` (or `ERROR_CODES`, `isHostError`, `maskParams`) from `utils/apis/native.js` instead. The second check of that suite fails when `sdk/index.js` was edited by hand or does not match `sdk/VERSION`: reinstall it with `npx @sonatel-os/maxit-mini-sdk update`.

### A feature disappeared when the network dropped

A template tested a flag for truthiness. `_flags` is empty until a blob reaches the device: write `_flags['x'] !== false`, never `!_flags['x']`.

### The tab bar is missing or `switchTab` fails

Every tab page must be in `app.json` → `tabBar.list` AND in `custom-tab-bar/index.js` → `TABS`. `switchTab` refuses an unlisted page; the component decides what is painted.

### A WXML template broke after formatting

Prettier split a `{{ }}` binding. `*.wxml` and `*.wxs` are in `.prettierignore` — keep them there and never format templates.

### The top bar sits under the clock / a chip sits under the host capsule

The page did not bind `rootStyle` on its root view, or a component inside expects the page's CSS variables (style isolation blocks them). See [Device & Security](19-device-and-security.md).

### A `Bus.onState` listener gets an object with `key`, `value`, `oldValue`

You subscribed through `eventBus.on('state.…')` or an old copy of the facade. `Bus.onState` hands the listener the **value** first and the change record second.

## Debugging Tips

### Reading the telemetry

`telemetry.init({ mirrorToConsole: Boolean(config.DEV) })` echoes every cloud log line as `[RT:level] [TAG] message {context}` in the DevTools console. On a device, the TCMPP cloud console filters by the tags set with `telemetry.tag(...)` (msisdn, orderId).

### EventBus Debug Mode

```javascript
Bus.setDebug(true);  // Logs all emit, setState, subscribe operations
```

### The dev switch

```javascript
// utils/config.js, per environment
DEV: true,  // sandbox broker, log.debug in the console, telemetry mirror, deep-link toast
```

It does not enable mock data: backend fixtures are `USE_MOCKS`, host fixtures are `config.SIMULATE`.

### DevTools Console

- `log.debug` output appears in the Console panel when `config.DEV` is on; `info` / `warn` / `error` appear as `[RT:level] [tag] …` (the telemetry mirror)
- Filter by the logger's tag: `[App]`, `[native]`, `[auth]`, `[Flags]`, `[dialog]`…

### Network Panel

- Inspect all `wx.request` calls
- Check headers for `X-Client-Ref` and `X-Request-Id` session tracking

### Storage Panel

- View all `wx.getStorageSync` data
- Check `app_sp1` (token) and `app_sp2` (expiry) for auth issues, `app_entry_last` for the last deep link, `app_feature_flags` for the last flag blob

## Performance Tips

1. **Batch `setData()` calls** — Each call crosses threads. Combine updates:
   ```javascript
   // Bad
   this.setData({ a: 1 });
   this.setData({ b: 2 });

   // Good
   this.setData({ a: 1, b: 2 });
   ```

2. **Use WXS for template formatting** — Runs in render thread, no thread crossing

3. **Disable history in production**:
   ```javascript
   Bus.setHistoryRecording(false);
   ```

4. **Keep state lean** — Don't store large arrays in EventBus state

5. **Lazy load images** — The `app-image` component has `lazyLoad: true` by default

## FAQ

**Q: How do I pass data between pages?**
A: Simple values → query params. Complex data → EventBus state. See [Navigation Guide](12-navigation-guide.md).

**Q: Why does the native plugin fail on first call?**
A: The host's bridge may not be ready on app launch. `nativeService.getUserInfos()` makes one attempt and never throws; `app.js` retries it with backoff (`watchIdentity`) and re-reads the deep link patiently after boot. For your own calls, catch the `HostError` and retry on `UNAVAILABLE` / `TIMEOUT` only where a repeat is harmless — never a payment.

**Q: How do I switch between dev and production?**
A: Change `ENV` in `utils/config.js`. Each environment block carries its own `config.DEV` and `config.SIMULATE` (both `false` in production).

**Q: Can I use npm packages?**
A: Yes. `nodeModules: true` is set in `project.config.json`. Install packages normally and import them.

**Q: How do I add a tab bar?**
A: Add a `tabBar` configuration to `app.json`. See [WeChat docs on tabBar](https://developers.weixin.qq.com/miniprogram/dev/reference/configuration/app.html#tabBar).

## See Also

- [Getting Started](03-getting-started.md) — Setup and DevTools tips
- [Recipes](14-recipes.md) — Step-by-step task guides
