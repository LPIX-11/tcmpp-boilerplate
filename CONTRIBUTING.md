# Contributing

## Toolchain

```bash
yarn install        # once; installs the husky pre-commit hook too
yarn test           # vitest — utils/**/*.test.js, node env, wx stub (vitest.setup.js), config from vitest.env.js
yarn test:watch
yarn lint           # eslint — correctness rules are errors, size rules are warnings
yarn format         # prettier on js/json/wxss
```

- **Yarn**, not npm. The lockfile is `yarn.lock`.
- **Pre-commit** runs lint-staged: `eslint --fix` + prettier on staged `.js`, prettier on `.json`/`.wxss`. It does not run tests — run `yarn test` before committing.
- **Prettier never formats WXML or WXS.** It splits `{{ }}` bindings and breaks the compile. Both are in `.prettierignore`; keep them there.
- **Nothing in the toolchain ships.** `project.config.json` → `packOptions.ignore` lists every toolchain file and folder, `*.test.js` and `*.md` included. When you add a tool file, add it there.
- **Tests never read `utils/config.js`.** It is gitignored, so `vitest.config.js` aliases every import of it to `vitest.env.js` (a sandbox build, host not simulated, no flag service): `yarn test` works on a fresh clone. A suite that needs another build mocks the config itself (`vi.mock('../config.js', …)`).
- Pure JS is unit-tested. Screens are walked manually in TCMPP DevTools: the WXML layer has no node harness, and a clean compile is not a working page.

## Code Style

### File Headers
Every utility file uses section headers:
```javascript
// ============================================================================
// MODULE NAME
// Brief description of purpose — and the WHY: the incident or constraint
// that shaped it, when there is one.
// ============================================================================
```

### JSDoc
Every exported function must have JSDoc with `@param`, `@returns`, and `@example` where helpful:
```javascript
/**
 * Brief description of what the function does.
 *
 * @param {string} name - Parameter description
 * @param {Object} [options] - Optional parameter
 * @returns {Promise<string>} What it returns
 *
 * @example
 * const result = await myFunction('value');
 */
```

### Logging
No `console.*` outside `utils/logger.js` (ESLint enforces it). Every module does:
```javascript
import { createLogger } from '../logger.js';
const log = createLogger('my-module');
log.debug('dev noise');        // console only, when config.DEV is on
log.warn('recoverable:', err); // telemetry + dev console
```
Never log secrets or PII: no tokens, no msisdn, no full names. See [Observability](docs/18-observability.md).

### Errors
Business failures are **tagged**, not thrown as classes: a function on the money path resolves a discriminated outcome (`{status: 'declined'}`) or rejects an `Error` carrying `status`; a host failure is the SDK's `HostError` carrying `code`, `hostMessage`, `uncertain` (read a payment failure with `utils/payment/outcome.js`, never with a regex). The `utils/errors/` hierarchy remains for code that wants typed throws; do not mix both in one module.

### Naming Conventions

| Element | Convention | Example |
|---------|-----------|---------|
| Files | kebab-case or camelCase, consistent per folder | `pull-refresh.js`, `page.js` |
| Folders | kebab-case | `input-spinner/` |
| Functions | camelCase | `formatXOF()` |
| Classes | PascalCase | `HttpClient` |
| Constants | UPPER_SNAKE | `STORAGE_KEYS` |
| Component prefix | `app-` | `<app-button>` |
| CSS prefix | `osn-` | `.osn-button` |
| Tests | beside the module | `clock.js` · `clock.test.js` |

### Import Order
1. Framework APIs (`wx.*`)
2. Utils (`../../utils/...`)
3. Local imports (`./...`)

### Shared SDK — do not fork
`utils/event/*` (EventBus) and `utils/json-sculpt/*` are shared across every mini-program built on this foundation. Fix consumers, not the engines; propose engine changes here, with the fleet in mind.

### Host boundary — one file calls the SDK
`utils/apis/native.js` is the ONLY file that calls the vendored SDK (`sdk/index.js`, `@sonatel-os/maxit-mini-sdk`). Pages, components and services import `nativeService` (or its named exports) from `utils/apis/native.js`, never `sdk/`. `utils/sdk-boundary.test.js` fails the suite otherwise; the one allowed exception is `utils/helpers/msisdn.js`, a pure helper that re-exports the SDK's msisdn rule.

- A plugin the SDK does not wrap yet is added in `native.js`, through `miniSDK.raw.invoke` (see the comment at the bottom of the file), and listed in the `nativeService` object.
- `sdk/` is the published, obfuscated build. **Never edit it by hand**: update it with `npx @sonatel-os/maxit-mini-sdk update`. ESLint and Prettier ignore the folder.
- The build's two switches (`config.DEV`, `config.SIMULATE`) live in `utils/config.js` and are handed to the SDK once, in `configureHost`. Do not branch on them elsewhere to fake a host answer.

## Adding a New Page

1. Create folder: `pages/your-page/`
2. Create 4 files: `index.js`, `index.wxml`, `index.wxss`, `index.json`
3. Register in `app.json` (`pages`; and `tabBar.list` + `custom-tab-bar/index.js` if it is a tab)
4. Bind `rootStyle` on the root view and `await getApp().globalData.initPromise` in `onLoad`
5. Add component declarations in `index.json`
6. Create a `README.md` in the page folder

See [Recipes: Adding a New Page](docs/14-recipes.md#adding-a-new-page) for the full template.

## Adding a New Component

1. Create the folder: `components/ui/your-component/`
2. Create 4 files following the existing pattern
3. Set `"component": true` in `index.json`
4. Create a `README.md` with the component template (Properties, Events, Slots, Usage)

See [Recipes: Adding a New Component](docs/14-recipes.md#adding-a-new-component) for the full template.

## Adding a New Utility

1. Create the file in the appropriate `utils/` subfolder, with its `.test.js` beside it
2. Add the section header comment
3. Export with JSDoc documentation
4. Update the folder's `README.md`

## Documentation

Every directory should have a `README.md`. When you add a new folder, add documentation.

## Commit Messages

Conventional commits, gitmoji optional, as the history does:
```
feat: :rocket: add user profile page
fix: :bug: resolve navigation stack overflow
chore: :wrench: update dependencies
docs: :memo: add modal component documentation
```
