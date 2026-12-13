# Money Path

Payment in this boilerplate is **one call** — `nativeService.pay(order)` from `utils/apis/native.js`, the app's only door to the vendored SDK (`sdk/`, installed by `npx @sonatel-os/maxit-mini-sdk update`; the call is the SDK's `miniSDK.pay`). The SDK owns everything that is the same in every app: building the host request, waiting the ten minutes a PIN sheet may take, the "identical transaction, continue?" prompt, reading the txnid under whatever name the host gave it, and flagging a debit it could not confirm. `nativeService.transfer(order)` is the person-to-person counterpart. App code never imports `sdk/` directly (`utils/sdk-boundary.test.js`).

What the boilerplate deliberately does **not** carry is the machinery around that call — the debt ledger, the verification oracle, the crash-recovery and resolution loops. Those depend on **what a purchase is** in your app (a ticket, a transfer, a subscription), so they live downstream (mp-events, dgid), not here. This page is the contract they must honour. Read it before you sell anything.

## The invariants

These hold no matter how you build the engine around `nativeService.pay`. They are why the fleet's money code looks the way it does.

1. **UNKNOWN is never NO.** Only two things prove nothing was debited: the customer declining, or a verification oracle answering `NO_DEBIT`. Everything else — a timeout, a lost callback, a plugin hang — is **uncertain**, and the debit may have happened. The SDK marks exactly this: a `HostError` with `error.uncertain === true` on `TIMEOUT` and on unnamed failures (`HOST_ERROR`); `utils/payment/outcome.js` is stricter still and keeps `REFUSED` uncertain too. A false "you were not charged" tells a debited customer to pay again. Never re-pay on an uncertain result — verify first.
2. **A debt record is written BEFORE the debit, and removed ONLY once the purchase is fulfilled.** If a record exists, you owe the customer. A crash between the debit and the confirmation is recovered from it. (This is the ledger you build downstream.)
3. **One order id, everywhere.** The same value rides the reservation (correlator), the debt record (key), the debit (the host's `idService`) and the oracle question. That is what makes recovery exact rather than a guess between two debits of the same amount. Pass it to `nativeService.pay` as `order.orderId`; the SDK carries it into the debit as `idService` (the name the host reads — see `HOST_CONTRACT.md` in the SDK repo).
4. **One debit fulfils exactly one order.** Remember consumed transaction ids; never let one txnid settle two orders.
5. **A free item never meets the rail.** Amount 0 → reserve → confirm → discover, with no payment sheet. Do not send a 0 F order to `nativeService.pay`: it is rejected as an invalid request (`INVALID`), not paid.
6. **The merchant code is never hand-edited.** `utils/payment/rail.js`: broker session → generated `config.js` → baked `0`. A `0` closes the rail (`merchantCode()` answers the string `'0'`); refuse to pay before reserving anything. The boilerplate keeps `rail.js` because *which* merchant a build pays into is app configuration, not SDK logic.

## Paying

```javascript
import { nativeService } from '../../utils/apis/native';
import { merchantCode } from '../../utils/payment/rail';
import { paymentFailure, isDefinitelyUnpaid, PAYMENT_FAILURE } from '../../utils/payment/outcome';

const code = merchantCode();
if (code === '0') {
  // Invariant 6: the rail is closed, nothing may be charged.
  return;
}

try {
  const result = await nativeService.pay({
    amount: item.price * qty,                 // XOF, never 0 (invariant 5)
    receiver: code,                           // the merchant CODE, from the broker session
    receiverName: 'Ma Boutique',
    orderId,                                  // invariant 3: your one id, everywhere
    reference,                                // your business reference, if you have one
    description: `Achat ${item.title}`,       // the line the customer reads on the sheet
  });
  // result.txnid              — the Orange Money transaction id, read whatever the host named it.
  // result.confirmedIdentical — true when the customer said yes to the identical-transaction prompt.
  // result.sent               — exactly what went on the wire, for your audit log.
  await ordersAPI.confirm(orderId, { externalReference: result.txnid });
} catch (err) {
  if (!isDefinitelyUnpaid(err)) {
    // Invariant 1: the debit MAY have happened. Do NOT offer to pay again.
    // Hand off to your verification step before anything else.
    return routeToResolution(orderId);
  }
  if (paymentFailure(err) === PAYMENT_FAILURE.NOT_SENT) {
    // The payment never left the app (no host, invalid request): say so.
  }
  // CANCELLED, DECLINED, DUPLICATE_LOCK: the customer was not debited; let them try again.
}
```

The promise can stay pending for up to ten minutes: the SDK waits that long for the host's PIN sheet before giving up with `TIMEOUT` (uncertain). Keep the page's state coherent for that long, and refuse a pull-to-refresh meanwhile (`pullRefresh(…, { blocked: true })`).

### Reading a failure

A rejected payment is the SDK's `HostError` (`code`, `hostMessage`, `uncertain`). Read it with `utils/payment/outcome.js`, never with a regex on the message:

| `paymentFailure(err)` | When | Debited? |
|-----------------------|------|----------|
| `PAYMENT_FAILURE.CANCELLED` | the customer closed the host's payment sheet (`CANCELLED`) | no |
| `PAYMENT_FAILURE.DECLINED` | the customer said no to « transaction identique — continuer ? » (`DECLINED`) | no |
| `PAYMENT_FAILURE.NOT_SENT` | the payment never left the app: no host, invalid request (`UNAVAILABLE`, `INVALID`) | no |
| `PAYMENT_FAILURE.DUPLICATE_LOCK` | the host's old identical-payment lock refused it, recognised by its wording (no txnid to retry) | no |
| `PAYMENT_FAILURE.UNCERTAIN` | anything else — `TIMEOUT`, `REFUSED`, an unnamed failure | **maybe** |

`isDefinitelyUnpaid(err)` is true for everything but `UNCERTAIN`. The rule is deliberately narrower than the SDK's own flag: the SDK reads `REFUSED` (« solde insuffisant », a wrong PIN) as unpaid, `outcome.js` keeps it uncertain and lets the backend's reconciliation say so. Guessing « unpaid » wrongly tells someone their money is safe when it may not be; guessing « uncertain » wrongly only costs a check.

### The identical-transaction prompt

The host refuses a second identical payment (same payer, merchant, amount) for ~15 minutes with a "… continuer ?" prompt that carries a `txnid`. **The SDK handles this for you**: it asks the customer through its `confirm` hook and, on yes, retries once with `{ txnid, caction: '1' }` — `caction` as a **string**, because the host's typed request rejects a number. A no rejects with `DECLINED`.

The boilerplate wires the hook once at boot, in `app.js#onLaunch`, with the app's own dialog:

```javascript
import { nativeService } from './utils/apis/native';
import { confirmDialog } from './utils/dialog';

nativeService.configureHost({ confirm: confirmDialog });
```

`confirmDialog(message)` (`utils/dialog.js`) shows the page's `#app-dialog` component when the page declares one and the system modal otherwise, and pauses the page's loading overlay while it asks. A single payment can ask differently through `nativeService.pay(order, { onIdentical })`.

## Transfers

```javascript
const { txnid, sender } = await nativeService.transfer({
  amount: 1000,
  receiver: '771234567',        // another subscriber's msisdn
  receiverName: 'Awa Bâ',       // optional
  message: 'Remboursement',     // optional
});
```

A person-to-person Orange Money transfer from the host's user. The host takes the sender from its own session and computes the fees itself. The failure rules are the same as `pay`: read a rejection with `paymentFailure`.

## What you build downstream (and why it is not here)

An app that sells things needs more than the call above. None of it ships in the boilerplate because each piece is domain-specific; build it in your app, honouring the invariants:

- **A debt ledger** (invariant 2) — a durable record written before the debit, keyed by the order id, carrying enough to fulfil later (amount, buyer, reference, your `meta`). mp-events' `pending-order` is the reference.
- **A verification oracle** (invariant 1) — a call to the fleet's txn-verify platform service that answers `DEBITED | NO_DEBIT | RETRY_LATER` for an uncertain debit. It is the only thing allowed to turn "uncertain" into "no". mp-events' `debit-verify` is the reference.
- **Recovery & resolution** — a pass at launch/show that gives every open debt one attempt with front-loaded backoff, and a resolution screen the customer can leave while the outcome still lands. mp-events' `order-recovery` is the reference.

The rule of thumb: **the SDK knows the host; your engine knows the purchase.** Keep the order id, the amount and the msisdn identical across the debit, the ledger and the oracle, and recovery stays exact.

## Testing

With `config.DEV` and `config.SIMULATE` both on (`utils/config.js`), `nativeService.pay` and `transfer` answer from the SDK's simulation: no host, no real debit, a txnid of the form `MP-DEV-…`. The simulation is refused against a production backend (`utils/payment/rail.js#simulationAllowed`): a simulated txnid confirmed on a live backend is a sale the ledger counts and nobody paid. With `config.SIMULATE` off, a dev build pays through the real host, on the sandbox.

`utils/payment/outcome.test.js` and `rail.test.js` cover the failure reader and the rail. The engines you build downstream should inject their hooks (pay, confirm, verify) so they test with no network either.

## See Also

- [API Layer](06-api-layer.md) — the host boundary (`utils/apis/native.js`), the broker session, and `httpClient`
- [Observability](18-observability.md) — every money step is telemetered; the SDK's `log` hook is wired to the app's logger in `configureHost`
- `sdk/` — the vendored SDK (never hand-edited, never imported outside `utils/apis/native.js`); its `HOST_CONTRACT.md` (in the SDK repo) is the observed truth of every host plugin
- [Payment](../utils/payment/README.md) — `rail.js` and `outcome.js`
