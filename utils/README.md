# Utils

Utility modules providing the core infrastructure for the boilerplate.

| Module | Path | Purpose |
|--------|------|---------|
| [API Layer](apis/README.md) | `utils/apis/` | HTTP client, the session token, the host boundary (`native.js`, the only caller of `sdk/`), withFixture, the example API module |
| [Services](services/README.md) | `utils/services/` | feature flags · host identity · clock · deep-link routing · screen guard · rolling code |
| [Payment](payment/README.md) | `utils/payment/` | merchant code rail · what a failed payment means (`outcome.js`) |
| [QR](qr/README.md) | `utils/qr/` | encoder · SVG image · dots view model |
| [Crypto](crypto/README.md) | `utils/crypto/` | SHA-256 + HMAC |
| [EventBus](event/README.md) | `utils/event/` | State management and event pub/sub (shared SDK) |
| [JSON Sculpt](json-sculpt/README.md) | `utils/json-sculpt/` | Declarative data transformation (shared SDK) |
| [Constants](constants/README.md) | `utils/constants/` | keys, headers, payment, analytics, dev fixtures (the build switches are in `config.js`) |
| [Formatters](formatters/README.md) | `utils/formatters/` | French dates, XOF amounts, strings |
| [Helpers](helpers/README.md) | `utils/helpers/` | identity · msisdn · scan · pull-refresh · haptic · page · navigation |
| [Behaviors](behaviors/README.md) | `utils/behaviors/` | Shared Behavior() mixins: loading, feature flags |
| [WXS](wxs/README.md) | `utils/wxs/` | View-thread template filters |
| [Mappers](mappers/README.md) | `utils/mappers/` | Sculpt schema definitions |
| [Fixtures](fixtures/README.md) | `utils/fixtures/` | Wire-shaped data for `USE_MOCKS` |
| [Errors](errors/README.md) | `utils/errors/` | Typed error classes (the money path uses tagged outcomes instead) |
| [Handlers](handlers/README.md) | `utils/handlers/` | Event handlers (placeholder) |
| Logger | `utils/logger.js` | `createLogger(tag)` — the only console boundary |
| Telemetry | `utils/telemetry.js` | TCMPP realtime cloud logs, portable |
| Tracking | `utils/tracking.js` | `wx.reportEvent` funnel |
| Theme | `utils/theme.js` | one colour → `--bs-primary*` tokens, AA-checked |
| Safe area | `utils/safe-area.js` | measured insets + host capsule width |
| Fonts | `utils/fonts.js` | global font faces, never blocking |
| [Dialog](../docs/19-device-and-security.md#dialogs--utilsdialogjs) | `utils/dialog.js` | `appDialog`, `confirmDialog`: every alert and confirmation, with a system-modal fallback |
| [Storage](../docs/13-storage-guide.md) | `utils/storage.js` | Safe wx storage wrapper |
| [Config](../docs/03-getting-started.md#utilsconfigjs--environment-configuration-gitignored) | `utils/config.js` | Environment configuration and the build's two switches, `config.DEV` and `config.SIMULATE` (gitignored; see `config.example.js`) |

Only `apis/native.js` imports the vendored host SDK (`../sdk/`); `sdk-boundary.test.js` enforces it, with `helpers/msisdn.js` as the one exception. Tests run against `vitest.env.js` in place of the gitignored `config.js`.

## See Also

- [Project Architecture](../docs/02-project-architecture.md) — How modules connect
- [Recipes](../docs/14-recipes.md) — Step-by-step task guides
