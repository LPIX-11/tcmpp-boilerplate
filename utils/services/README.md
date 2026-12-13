# Services

Stateful modules above the API layer. They know **time, the device and the host**; the app's domain stays in the app.

| File | Export | Purpose |
|------|--------|---------|
| `clock.js` | `serverNow`, `noteServerDate`, `noteServerInstant`, `clockOffsetMs`, `isServerClockKnown` | The server's clock: from the gateway's `Date` header, or, finer, from an ISO instant the server stated in a body (`noteServerInstant(iso)`, which outranks the header for ten minutes) |
| `deeplink.js` | `ENTRY_ALIASES`, `entryValue`, `quantityOf`, `routeForEntry`, `maskedEntry`, `describeEntry` | Routing for what a host deep link carried. The reading is the SDK's, through `nativeService.readDeeplink`; the routing keys are app vocabulary and stay here |
| `flags.js` | `refresh`, `isOn`, `offBehaviour`, `offMessage`, `getMaintenance`, `snapshot`, `onChange`, `startAutoRefresh`, `stopAutoRefresh` | Remote feature flags (`GET {FLAGS_URL}/{APP_ID}`). **Fail-open**: service down, timeout, garbage payload or no cache all mean every feature on, no maintenance. Opt-in: with no `config.FLAGS_URL` nothing is requested. Reads are synchronous, from memory; the last blob is kept in storage. Pages use `utils/behaviors/flags.js` |
| `host-identity.js` | `hostMissOf`, `isHostRefusal`, `retryDelayMs`, `shouldReport`, `hostInfoOf` | What to do when the host gives no user: keep the reason (`{code, hostMessage}`), tell a refusal from a silence, pace the retries (3 s doubling to 30 s), report a miss sparsely with the host's version. Pure: no `wx`, no Bus |
| `screen-guard.js` | `guardScreen`, `releaseScreen`, `isScreenGuarded` | Capture mask while a code shows, reference-counted. The mask is `nativeService.protectScreen` on both platforms (Android FLAG_SECURE, the host's `block_screen` on iOS), plus a JS overlay |
| `rolling-code.js` | `rollingPayload`, `parseScan`, `verifyScan`, `ROLLING_CONFIG` | Anti-screenshot QR: `<code>.<mac>` over a 15-second window |

The money engines (checkout, the debt ledger, the verification oracle, recovery) are **not** here: the debit is `nativeService.pay` (`utils/apis/native.js`), and the orchestration around it is app-specific and lives downstream. See [Money Path](../../docs/17-money-path.md).

No service imports `sdk/`: host calls go through `utils/apis/native.js`. Every module has its tests beside it (`yarn test`).

## See Also

- [Money Path](../../docs/17-money-path.md)
- [Device & Security](../../docs/19-device-and-security.md)
- [App Lifecycle](../../docs/04-app-lifecycle.md) — where flags, host identity and deep links are wired
- [Behaviors](../behaviors/README.md) — `flagsBehavior`
