# Constants

Centralized configuration values. No magic numbers or strings anywhere in the codebase. Environment URLs, app ids and the build's two switches (`config.DEV`, `config.SIMULATE`) are NOT here: they live in the gitignored `utils/config.js` — a build is a config, never an edited constant.

## Exports

| Constant | Purpose |
|----------|---------|
| `STORAGE_PREFIX`, `STORAGE_KEYS` | Storage keys, prefixed per app (tokens, base URL, merchant code, user, clock offset, last deep link, feature flags; `PENDING_ORDER` and `CLAIMED_TXN` are reserved for the app's money-safety ledgers, which no module here writes) |
| `AUTH_CONFIG` | Broker token renewal: `RENEWAL_INTERVAL_MS` (3 min), `EXPIRY_BUFFER_MS` (30 s) |
| `HTTP_CONFIG` | Timeout, session prefix, the attribution headers, `CHANNEL` |
| `PAYMENT_CONFIG` | Merchant line, name, fees, message, `ORDER_PREFIX`; `MERCHANT_CODE` stays `0` (the broker serves the real one) |
| `ANALYTICS_PREFIX`, `ANALYTICS_EVENTS` | Funnel event names (one prefix per mini-program, allocated by Sonatel) |
| `DEV_FALLBACK` | The persona (`MSISDN`, `FULL_NAME`) and contact book handed to the SDK as fixtures, served only when `config.DEV && config.SIMULATE`. Never an identity of last resort |
| `ERROR_MESSAGES`, `SUCCESS_MESSAGES` | User-facing strings (French) |

## Adding a New Constant

```javascript
// In utils/constants/index.js
export const MY_CONFIG = Object.freeze({
  SETTING_A: 'value',
  SETTING_B: 42,
});
```

## See Also

- [Getting Started](../../docs/03-getting-started.md) — The config file and its two switches
- [Storage Guide](../../docs/13-storage-guide.md) — What each key holds
