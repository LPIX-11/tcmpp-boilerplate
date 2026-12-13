# API Layer

The API layer handles all communication with backend services and with the host app.

## Architecture

```
utils/apis/
├── http.js       # HttpClient — wraps wx.request; awaits auth() before every call
├── auth.js       # The session token: cached, renewed before expiry, dropped when refused
├── native.js     # THE HOST BOUNDARY — the only file that calls the vendored SDK (sdk/)
├── fallback.js   # withFixture(realFn, fixtureFn) — mocks, strictly opt-in
└── index.js      # itemsAPI — the EXAMPLE module every resource module copies
```

## HttpClient (`utils/apis/http.js`)

A singleton HTTP client with automatic authentication, session tracking, attribution headers and a unified response format.

```javascript
import { httpClient } from '../utils/apis/http';

const res = await httpClient.get('/items', { query: { page: 1 } });
const res = await httpClient.post('/items', { name: 'Pass' });
const res = await httpClient.put('/items/1', { name: 'Pass+' });
const res = await httpClient.patch('/items/1', { name: 'Pass+' });
const res = await httpClient.delete('/items/1');
```

### Unified Response Format

Success resolves, failure **rejects**, both with the same shape:

```javascript
{
  success: true,           // 2xx?
  data: { ... },           // body (null on error)
  error: null,             // { code, message } on error
  headers: { ... },
  status: 200,
}
```

`error.message` is produced by `messageOf(body)`: RFC 7807 `detail` first, a validation `errors` map flattened (`quantity: must be at most 10 · name: required`), the server's own words recovered even from a body that is not valid JSON or was cut short. Branch on `status`, show your own copy, send the message to telemetry.

### Headers on every request

| Header | Value |
|--------|-------|
| `Authorization` | `Bearer <broker token>` |
| `X-Customer-MSISDN`, `X-Acting-User` | the host user's msisdn (`setMsisdn`, done at boot) |
| `X-Acting-Role` | an app-defined role (`setActingRole`), only when set |
| `X-Acting-Org` | the organisation acted for: the call's `options.organisationId` when given, else the default (`setOrganisationId`); only when one is set |
| `X-Channel` | `MAXIT_MINIAPP` |
| `X-Client-Ref` | the session id (`APP-a1b2c3d4`), stable for the visit |
| `X-Request-Id` | `<session>-<count>`, unique per call |

Every response's `Date` header feeds `utils/services/clock.js` (`serverNow()`).

`httpClient.getMsisdn()` returns the host user's msisdn (null before boot resolved it). A call about ONE organisation passes it per call, which wins over the default for that call:

```javascript
await httpClient.get('/members', { organisationId: 42 });   // X-Acting-Org: 42, this call only
```

### A refused token: one replay

A 401 is the gateway refusing the token (revoked, rotated, a clock gone wrong): nothing reached the service. The client drops that token (`invalidateToken`) and replays the call **once** on a fresh one — a POST included. A second 401 is surfaced like any other failure.

## Authentication — the auth broker (`utils/apis/auth.js`)

**No client secret ships in the app**, and no broker request is written in it: the SDK runs the whole handshake.

```
auth() ──► openSession()  (utils/apis/native.js → the SDK's session)
             one-time code: from the host — or from the sandbox broker when config.DEV
             ──► exchanged with the broker ──► { accessToken, expiresIn, baseUrl, merchantCode? }
```

The call is the same in DevTools, on a test phone and in production; `config.DEV` decides which broker answers and where the code comes from. `auth()` takes no argument.

What `auth.js` keeps is the app's part:

- `auth()` is cached in memory, **single-flight**, renewed before expiry (`AUTH_CONFIG`: 30 s buffer, 3 min cap). `httpClient` awaits it before every request, so you never call it yourself.
- `invalidateToken(refused)` drops a token the gateway refused, so the next call mints a new one. Only the refused token is dropped: a newer one minted meanwhile stays.
- The broker's `baseUrl` becomes the client's base (`config.API_URL_OVERRIDE` wins when set). `config.BASE_URL` is only the pre-auth default.
- A `merchantCode` served with the session is handed to `utils/payment/rail.js`.
- Storage keeps a fallback copy (`STORAGE_KEYS.TK_*`, `BASE_URL`); memory is the source of truth. `resetAuth()` forces a new flow.

Configure `APP_ID` per environment in `utils/config.js` (copy `utils/config.example.js`). The SDK knows where the broker lives (the sandbox when `config.DEV`, production otherwise); `config.GATEWAY_URL` is only an override and stays empty otherwise. Until Sonatel registers your `APP_ID`, every live call fails at authentication — loudly, on purpose.

## withFixture (`utils/apis/fallback.js`)

```javascript
const raw = await withFixture(
  () => httpClient.get('/items'),      // the real call (rejects with the unified shape)
  () => ITEMS_FIXTURE                  // served ONLY when config.USE_MOCKS is true
);
```

Mocks are strictly opt-in. With `USE_MOCKS` off, a live failure throws an `Error` carrying `status` and the server's message, never plausible fixture data. The old "fallback to fixtures on 5xx" pattern kept resurrecting demo rows on transient failures and masked real bugs.

## An API module (`utils/apis/index.js`)

One module per backend resource, a plain object of async functions:

```javascript
const list = async ({ limit = 10, offset = 0 } = {}) => {
  const raw = await withFixture(
    () => httpClient.get(ENDPOINTS.ITEMS, { query: { limit, offset } }),
    () => ({ content: ITEMS_FIXTURE.slice(offset, offset + limit), total: ITEMS_FIXTURE.length })
  );
  return { items: sculpt.data({ data: raw?.content || [], to: ItemSchema }), total: raw?.total || 0 };
};

export const itemsAPI = { list, get, create };
```

Rules: auth is not the module's job; every call goes through `withFixture`; the wire shape never reaches a page (a sculpt schema or a mapper runs here); errors are thrown and the page owns the UI.

## The host boundary

`utils/apis/native.js` is the ONLY file that calls the fleet SDK (`sdk/index.js`, the vendored `@sonatel-os/maxit-mini-sdk`). The host's quirks — a failure answered through the success callback, a msisdn as the subscriber typed it, the one-shot deep-link params, launch options repeated on every resume — are handled once in the SDK. Pages, components and services import `nativeService` (or the named exports) from `native.js`, never `sdk/`, so a change of SDK touches one file. `utils/sdk-boundary.test.js` enforces it; the one exception is `utils/helpers/msisdn.js`, which re-exports the SDK's msisdn rule.

```javascript
import { nativeService, ERROR_CODES, isHostError } from '../../utils/apis/native';
```

| Export | Does |
|--------|------|
| `configureHost({confirm})` | Configures the SDK once, in `app.js#onLaunch`: `config.DEV`, the simulation, the broker `APP_ID`, the dev fixtures, the SDK's log sink, and `confirm` — the app's dialog for the « transaction identique — continuer ? » prompt (the SDK falls back to `wx.showModal`). |
| `getUserInfos()` | The host user → `{msisdn, fullName}` (nine digits, name from the parts the host sent). The ONLY identity source: there is no login screen. One host call, **never throws**: a miss resolves `{msisdn: null, fullName: null, miss: {code, hostMessage}}`. No dev placeholder identity. |
| `openSession()` | The broker session → `{accessToken, baseUrl, expiresIn}`. Used by `auth.js`; rejects a `HostError` (`INVALID` without an `APP_ID`, `REFUSED`, `UNAVAILABLE` / `TIMEOUT`). |
| `getContacts()` | The device's contacts as `{name, msisdn[]}`; never throws (a refusal is an empty list). |
| `scan({cameraOnly})` | The host camera, once → `{code, albumAllowed}`. Prefer `utils/helpers/scan.js`. |
| `protectScreen(on)` | Masks (or unmasks) the screen in captures on both platforms → `{platform, masked}`. The host's mask is host-wide and does not lift itself. Never simulated. Prefer `utils/services/screen-guard.js`. |
| `readDeeplink(options)` | The deep link the host opened us from, both doors merged; one-shot across `onShow` repeats (`null` on a resume). Pass the FULL launch / show options. |
| `pay(order, options)` | An Orange Money merchant payment → `{txnid, confirmedIdentical, sent}`. See [Money Path](17-money-path.md). |
| `transfer(order)` | A person-to-person Orange Money transfer → `{txnid, sender, sent}`. Same failure rules as `pay`. |
| `ERROR_CODES`, `isHostError`, `maskParams` | Re-exported from the SDK: the `HostError` codes (`UNAVAILABLE`, `TIMEOUT`, `CANCELLED`, `DENIED`, `REFUSED`, `DECLINED`, `INVALID`, `HOST_ERROR`), the type guard, and the phone-number mask for logs. |

### The two switches

`configureHost` hands the SDK `dev: config.DEV` and `simulate: simulationAllowed()` (`utils/payment/rail.js`). The app keeps no dev logic beyond that.

| Build | Config | What answers |
|-------|--------|--------------|
| DevTools | `config.DEV` + `config.SIMULATE` | Plugins (user, payment, transfer, contacts, scanner) answer from fixtures — the persona and contact book are `DEV_FALLBACK` (constants); the sandbox broker opens the session |
| A test phone on the sandbox | `config.DEV` | The real host; the sandbox broker gives the one-time code |
| Production | neither | The real host and the production broker |

`config.SIMULATE` is ignored unless `config.DEV` is on, and refused against a production backend (`isProductionBackend`), with a warning in the log: a simulated txnid confirmed on a live backend is a sale nobody paid.

### Adding a host call

A plugin the SDK does not wrap yet goes through its raw door, in `native.js` and nowhere else:

```javascript
// In utils/apis/native.js, under « ADD YOUR HOST CALLS HERE »:
export const share = (data) => miniSDK.raw.invoke('share', data, { strict: false });

export const nativeService = { configureHost, getUserInfos, …, share };
```

Add a type in `types/native.js` if the payload has a shape.

### The SDK itself

`sdk/` is the published, obfuscated build (its version is in `sdk/VERSION`). Never edit it: update it with `npx @sonatel-os/maxit-mini-sdk update`. ESLint and Prettier ignore the folder.

## Type Definitions

JSDoc types are defined in:
- `types/http.js` — `IUnifiedResponse`, `IAPIClient`
- `types/native.js` — `NativePluginOptions`, `NativeUserInfo`

## See Also

- [JSON Sculpt Guide](07-json-sculpt-guide.md) — Transform API responses
- [Money Path](17-money-path.md) — `nativeService.pay` and reading its failures
- [App Lifecycle](04-app-lifecycle.md) — Where identity is resolved during init
- [Constants](../utils/constants/README.md) — `STORAGE_KEYS`, `AUTH_CONFIG`, `HTTP_CONFIG`, `DEV_FALLBACK`
