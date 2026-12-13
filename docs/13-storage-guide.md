# Storage Guide

## wx Storage Basics

- **Synchronous API** — `wx.getStorageSync` / `wx.setStorageSync`
- **10 MB quota** per mini-program
- **Persistent** — data survives app restarts and updates
- **Can throw** — quota exceeded, data corruption, platform bugs

## Storage Wrapper (`utils/storage.js`)

Safe wrappers that never throw. Every method catches errors, logs a warning through the logger, and returns a sensible default.

### API Reference

| Method | Returns | Description |
|--------|---------|-------------|
| `storage.get(key, default?)` | `any` | Read value, returns `default` on failure |
| `storage.set(key, value)` | `boolean` | Write value, returns `true` on success |
| `storage.remove(key)` | `boolean` | Delete key, returns `true` on success |
| `storage.clear()` | `boolean` | Delete all storage — **never call it in an app that keeps a debt ledger** |
| `storage.info()` | `Promise<{currentSize, limitSize}>` | Usage in KB |
| `storage.getOrSet(key, factory)` | `any` | Read or compute + cache |

### Examples

```javascript
import { storage } from '../../utils/storage';
import { STORAGE_KEYS } from '../../utils/constants/index';

storage.set(STORAGE_KEYS.USER_DATA, { msisdn, fullName });
const user = storage.get(STORAGE_KEYS.USER_DATA, null);

// Cache-or-compute pattern
const deviceId = storage.getOrSet('app_device_id', () => Date.now().toString(36));
```

## Storage Keys Convention

Defined in `utils/constants/index.js`, every key built from `STORAGE_PREFIX` (`app_` by default — **change it per app**: a shared device may host several mini-programs built on this foundation, and their ledgers must never collide).

| Key | Holds | Owner |
|-----|-------|-------|
| `TK_ACCESS`, `TK_EXP`, `BASE_URL` | the broker token, its expiry, the upstream base (fallback copy) | `apis/auth.js` |
| `MERCHANT_CODE` | the merchant code the broker served | `payment/rail.js` |
| `USER_DATA` | the host user | reserved: nothing here writes it |
| `PENDING_ORDER` | **money-safety**: debts owed to the customer | reserved for the app's debt ledger (no module here) |
| `CLAIMED_TXN` | **money-safety**: transaction ids already consumed | reserved for the app's ledger (no module here) |
| `CLOCK_OFFSET` | server-minus-local clock offset | `services/clock.js` |
| `ENTRY_LAST` | the last deep-link params (support reads it in DevTools › Storage) | `app.js` |
| `FEATURE_FLAGS` | the last feature-flag blob that reached this device | `services/flags.js` |

`PENDING_ORDER` and `CLAIMED_TXN` are reserved names: the checkout engines that write them are app-specific and live downstream ([Money Path](17-money-path.md), invariants 2 and 4). They stay in the constants so every app on this foundation keeps its ledgers under the same keys.

**Never clear the money-safety keys.** A record in `PENDING_ORDER` is the customer's proof that we owe them. If an app needs a data-epoch wipe (schema change), it must preserve identity, debts and claimed transactions.

## Testing

`vitest.setup.js` backs `wx.*StorageSync` with a real in-memory Map, so a module's read-back (the clock offset, the flag blob, the merchant code) is exercised for real; `globalThis.__resetWxStorage()` clears it between tests.

## See Also

- [API Layer](06-api-layer.md) — Token storage uses `STORAGE_KEYS`
- [Money Path](17-money-path.md) — The ledgers an app builds, and why
