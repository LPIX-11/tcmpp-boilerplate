# Observability

Three rails, three jobs. None of them may ever throw into the app.

| Module | Rail | For |
|--------|------|-----|
| `utils/logger.js` | console (dev) + telemetry | every module's log lines |
| `utils/telemetry.js` | `wx.getRealtimeLogManager()` | readable production logs support can search |
| `utils/tracking.js` | `wx.reportEvent` | funnel counts on the host's dashboards |

## Logger — the only console boundary

ESLint forbids `console.*` everywhere except `utils/logger.js`.

```javascript
import { createLogger } from '../logger.js';
const log = createLogger('checkout');

log.debug('draft resolved', draft);   // console only when config.DEV is on, never shipped
log.info('order placed');            // telemetry info (+ dev console mirror)
log.warn('booking failed:', err);    // telemetry warn
log.error('unhandled:', err);        // telemetry error
```

Variadic args are shaped into `message` + `{detail}`; Errors flatten to their message. **Never log secrets or PII**: no tokens, no msisdn, no full names.

## Telemetry — TCMPP realtime cloud logs

Portable, zero-import module. `app.js` calls `telemetry.init({appName, mirrorToConsole: Boolean(config.DEV)})` first thing in `onLaunch`.

```javascript
telemetry.tag(msisdn);                 // a cloud-searchable filter for this session
telemetry.tag(orderId);                // support pulls one order's whole story
telemetry.info('ACHAT', 'Débit confirmé par le host', { orderId, txnid });
telemetry.warn('NATIF', 'merchantPay rejeté', { error: err.message });
```

Conventions:

- **Tags** are domain words in caps. The boilerplate itself writes `BOOT` (the host user: a miss, with the host's words and version; a user obtained after retries), `ENTRY` (deep links, masked) and `SECURITY` (capture mask, screenshots); an app adds its own (`ACHAT`, `HTTP`, `RECOUVREMENT`…). Lines sent through `createLogger(tag)` carry the module's tag (`native`, `auth`, `Flags`…).
- **The SDK logs through the app**: `configureHost` wires the SDK's `log` hook to `createLogger('native')`, so every host call is in the same stream.
- **A host miss is reported sparsely** (`utils/services/host-identity.js#shouldReport`: attempts 1, 2, 5, 10, 20, 50, then every 100th), so a device that never gets a user does not fill the log.
- **Messages are French and business-readable**: support reads them, not developers.
- Values are truncated (300 chars), contexts bounded (1500 chars), base64 blobs stripped. Cost is payload size only; the runtime batches uploads.

## Tracking — funnel events

```javascript
import { reportEvent } from '../../utils/tracking';
import { ANALYTICS_EVENTS } from '../../utils/constants/index';

reportEvent(ANALYTICS_EVENTS.PAYMENT_SUCCESS, { amount: 2500 });
```

Event names live in `ANALYTICS_EVENTS` with one prefix per mini-program (`ANALYTICS_PREFIX`, allocated by Sonatel as `00xSN_XXX_`). Replace the placeholder before shipping. `app.js` reports `APP_LAUNCH`, `USER_LOADED` and `USER_LOAD_FAILED`; the purchase and recovery names (`CHECKOUT_INITIATED`, `PAYMENT_*`, `RECOVERY_*`) are in the catalogue for the engine your app builds, and nothing here reports them.

## What goes where

| Situation | Call |
|-----------|------|
| Debugging a value while developing | `log.debug` |
| Something recoverable happened | `log.warn` (lands in telemetry) |
| A business milestone (paid, issued, recovered) | `telemetry.info('ACHAT', …)` **and** `reportEvent(…)` |
| A screenshot was taken while a code showed | `telemetry.warn('SECURITY', …)` |
| An uncaught error | `app.js` does it: `log.error` + `EVENTS.APP_ERROR` |

## See Also

- [Money Path](17-money-path.md) — what an app's engine should telemeter
- [Troubleshooting](15-troubleshooting.md) — reading the cloud console
