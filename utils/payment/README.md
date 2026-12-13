# Payment

The Orange Money debit itself is `nativeService.pay(order)` (and `nativeService.transfer(order)`) from `utils/apis/native.js`, which calls the vendored SDK — the SDK builds the host request and handles the "identical transaction — continuer ?" prompt. This folder keeps what is the app's: which merchant the **build** pays into, and how a failure is read.

| File | Export | Purpose |
|------|--------|---------|
| `rail.js` | `merchantCode`, `setSessionMerchantCode`, `resetMerchantCode` | Which merchant this build pays into: broker session → `config.js` → baked `0` (rail closed). A code served with the session is handed over by `utils/apis/auth.js` and kept in storage; `merchantCode()` answering `'0'` means refuse to charge. |
| `rail.js` | `isProductionBackend`, `simulationAllowed` | Whether this build talks to the production backend, and whether it may fake the host: only with `config.DEV` and `config.SIMULATE` on, and never against production. |
| `outcome.js` | `paymentFailure(error)`, `isDefinitelyUnpaid(error)`, `PAYMENT_FAILURE` | What a failed payment means for the money, read from the `HostError` code: `CANCELLED`, `DECLINED`, `NOT_SENT`, `DUPLICATE_LOCK` (not debited) or `UNCERTAIN` (the money may have moved). Narrower than the SDK's own flag on purpose: `REFUSED` stays uncertain. |

The checkout/ledger/recovery engines that used to sit here are app-specific and live downstream — see [Money Path](../../docs/17-money-path.md) for the invariants and how to build them around `nativeService.pay`.

## See Also

- [Money Path](../../docs/17-money-path.md)
