# API Layer

HTTP communication, authentication, the host boundary, and the shape of a backend module.

## Modules

| File | Export | Purpose |
|------|--------|---------|
| `http.js` | `httpClient`, `HttpClient`, `messageOf` | HTTP client: awaits `auth()`, unified response, attribution headers (`options.organisationId` per call), problem-details messages, one replay on a 401, `getMsisdn()` |
| `auth.js` | `auth()`, `invalidateToken(refused)`, `resetAuth()` | The session token: opened by `openSession()` (the SDK runs the broker handshake — no client secret, no broker request here), cached, single-flight, renewed before expiry, dropped when the gateway refuses it |
| `native.js` | `nativeService` (`configureHost`, `getUserInfos`, `openSession`, `getContacts`, `scan`, `protectScreen`, `readDeeplink`, `pay`, `transfer`), `ERROR_CODES`, `isHostError`, `maskParams` | THE HOST BOUNDARY: the only file that calls the vendored SDK (`sdk/index.js`). Everything else imports from here |
| `fallback.js` | `withFixture(realFn, fixtureFn)` | Mocks, strictly opt-in (`config.USE_MOCKS`) |
| `index.js` | `itemsAPI` | The EXAMPLE resource module: copy it per backend resource |

## Quick Reference

```javascript
import { itemsAPI } from '../../utils/apis/index';
import { nativeService } from '../../utils/apis/native';

// API call (auth handled by httpClient; fixtures only under USE_MOCKS)
const { items, total } = await itemsAPI.list({ limit: 10 });

// Host call: never throws; a miss resolves { msisdn: null, fullName: null, miss }
const { msisdn, fullName } = await nativeService.getUserInfos();
```

## Rules

- Never import `sdk/` outside `native.js` (`utils/sdk-boundary.test.js`). A plugin the SDK does not wrap is added in `native.js` through `miniSDK.raw.invoke`.
- Never edit `sdk/`: update it with `npx @sonatel-os/maxit-mini-sdk update`.
- `auth()` takes no argument and is the same call in DevTools, on a test phone and in production; `config.DEV` and `config.SIMULATE` are handed to the SDK once, in `configureHost`.

## See Also

- [API Layer Guide](../../docs/06-api-layer.md) — Full documentation
- [JSON Sculpt Guide](../../docs/07-json-sculpt-guide.md) — Response transformation
