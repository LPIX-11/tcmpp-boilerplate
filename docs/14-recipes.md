# Recipes

Step-by-step cookbook for common tasks. Each recipe includes complete code you can copy.

---

## Adding a New Page

### 1. Create the folder and files

```
pages/my-page/
├── index.js
├── index.json
├── index.wxml
└── index.wxss
```

### 2. Register in app.json

```json
{
  "pages": [
    "pages/index/index",
    "pages/demo/index",
    "pages/my-page/index"
  ]
}
```

### 3. Page JS template

```javascript
import { createPageHelpers, showToast } from '../../utils/helpers/page';

const app = getApp();
const { STATE_KEYS } = app.globalData;

Page({
  data: {
    isLoading: true,
  },

  async onLoad(options) {
    // Wait for app initialization
    await app.globalData.initPromise;

    // Setup EventBus subscriptions (if needed)
    this._helpers = createPageHelpers(this, {
      // pageDataKey: STATE_KEYS.EVENTBUS_KEY,
    });
    this._helpers.subscribe();
    this._helpers.loadInitial();
  },

  onUnload() {
    if (this._helpers) {
      this._helpers.unsubscribe();
    }
  },
});
```

### 4. Page JSON template

```json
{
  "usingComponents": {
    "app-nav-bar": "/components/ui/nav-bar/index",
    "app-button": "/components/ui/button/index",
    "app-typography": "/components/ui/typography/index"
  }
}
```

### 5. Page WXML template

```xml
<view class="d-flex flex-column w-100" style="min-height: 100vh;">
  <app-nav-bar title="My Page" />

  <view class="d-flex flex-column gap-3 p-3" style="flex: 1;">
    <app-typography size="16" weight="700" color="#333">
      Page Title
    </app-typography>

    <!-- Your content here -->
  </view>
</view>
```

---

## Adding a New Component

### 1. Create the folder

```
components/ui/my-widget/
├── index.js
├── index.json
├── index.wxml
└── index.wxss
```

### 2. Component JS template

```javascript
Component({
  options: {
    multipleSlots: true,  // Enable named slots (if needed)
  },

  properties: {
    title: { type: String, value: '' },
    disabled: { type: Boolean, value: false },
  },

  data: {
    internalState: false,
  },

  lifetimes: {
    attached() {
      // Component inserted into page
    },
    detached() {
      // Cleanup
    },
  },

  methods: {
    handleTap() {
      if (this.data.disabled) return;
      this.triggerEvent('press', { value: this.data.internalState });
    },
  },
});
```

### 3. Component JSON

```json
{
  "component": true,
  "usingComponents": {}
}
```

### 4. Register in consuming page

```json
{
  "usingComponents": {
    "app-my-widget": "/components/ui/my-widget/index"
  }
}
```

### 5. Create a README.md for the component

Follow the template in [Components Overview](08-components-overview.md).

---

## Making an API Call

One module per backend resource. Copy `utils/apis/index.js` (the `itemsAPI` example) to `utils/apis/products.js`.

### 1. Name the endpoints and the fixture

```javascript
import { httpClient } from './http.js';
import { withFixture } from './fallback.js';
import { sculpt } from '../json-sculpt/sculpt.js';
import { ProductSchema } from '../mappers/product.sculpt.js';
import { PRODUCTS_FIXTURE } from '../fixtures/products.js'; // wire-shaped

const ENDPOINTS = Object.freeze({ PRODUCTS: '/products' });
```

### 2. Write the function

```javascript
const list = async ({ limit = 20, offset = 0 } = {}) => {
  const raw = await withFixture(
    () => httpClient.get(ENDPOINTS.PRODUCTS, { query: { limit, offset } }),
    () => ({ content: PRODUCTS_FIXTURE, total: PRODUCTS_FIXTURE.length })
  );
  return {
    items: sculpt.data({ data: raw?.content || [], to: ProductSchema }),
    total: raw?.total || 0,
  };
};

export const productsAPI = { list };
```

Authentication is not your job: `httpClient` awaits the broker token before every call. Fixtures serve only under `config.USE_MOCKS`; with mocks off a failure throws an `Error` carrying `status` and the server's message.

### 3. Call from a page

```javascript
import { productsAPI } from '../../utils/apis/products';
import { createLogger } from '../../utils/logger';

const log = createLogger('products');

Page({
  behaviors: [loadingBehavior],
  async onLoad() {
    await this.withLoading(async () => {
      const { items } = await productsAPI.list({ limit: 10 });
      this.setData({ products: items });
    });
  },
});
```

`withLoading` owns `isLoading` / `hasError` / `errorMessage`; branch on `err.status` for your own copy, and keep the server's English `detail` for telemetry (`log.warn`), never for the screen.

---

## Creating a Sculpt Schema

### 1. Examine your API response

```json
{
  "product_id": "abc",
  "product_name": "Widget",
  "unit_price": 29.99,
  "in_stock": true,
  "category": { "cat_id": 1, "cat_name": "Electronics" }
}
```

### 2. Define the schema

Create `utils/mappers/product.sculpt.js`:

```javascript
export const ProductSchema = {
  id: '@link.product_id',
  name: '@link.product_name',
  price: '@link.unit_price::number',
  inStock: '@link.in_stock::boolean',
  categoryName: '@link.category.cat_name',

  formattedPrice: (data) => formatPrice(data.unit_price), // utils/formatters/money.js
};
```

### 3. Use in the API module

```javascript
import { ProductSchema } from '../mappers/product.sculpt.js';

const list = async () => {
  const raw = await withFixture(() => httpClient.get('/products'), () => PRODUCTS_FIXTURE);
  return sculpt.data({ data: raw, to: ProductSchema });
};
```

---

## Adding a Host Call

Every host call lives in `utils/apis/native.js`, the only file allowed to import the SDK (`utils/sdk-boundary.test.js` fails otherwise). Check first whether `nativeService` already has it: identity, the session, payment, transfer, contacts, the scanner, the capture mask and the deep link are wrapped.

### 1. Add to `utils/apis/native.js`

A plugin the SDK does not wrap yet goes through its raw door, under « ADD YOUR HOST CALLS HERE »:

```javascript
export const share = (data) => miniSDK.raw.invoke('share', data, { strict: false });
```

Do not branch on `config.DEV` / `config.SIMULATE` to fake an answer: the simulation is the SDK's, configured once in `configureHost`.

### 2. Add to nativeService export

```javascript
export const nativeService = {
  configureHost,
  getUserInfos,
  …,
  share,
};
```

### 3. Call it from a page

```javascript
import { nativeService, isHostError } from '../../utils/apis/native';

try {
  await nativeService.share({ title: 'Mon reçu' });
} catch (err) {
  if (isHostError(err)) {
    log.warn('share failed:', err.code);
  }
}
```

### 4. Add type definition (optional)

In `types/native.js`, add JSDoc typedef.

Never edit `sdk/`: when the SDK gains the wrapper, update it with `npx @sonatel-os/maxit-mini-sdk update` and replace the raw call.

---

## Taking a Payment

The debit is one call, `nativeService.pay(order)`; a failure is read by what happened to the money, never by its message:

```javascript
import { nativeService } from '../../utils/apis/native';
import { merchantCode } from '../../utils/payment/rail';
import { isDefinitelyUnpaid } from '../../utils/payment/outcome';

const code = merchantCode();
if (code === '0') {
  return; // the rail is closed: refuse to charge
}

try {
  const { txnid } = await nativeService.pay({
    amount: item.price,
    receiver: code,
    receiverName: 'Ma Boutique',
    description: `Achat ${item.title}`,
    orderId,
  });
  await ordersAPI.confirm({ orderId, txnid });
} catch (err) {
  if (isDefinitelyUnpaid(err)) {
    showToast('Paiement annulé');   // cancelled, declined, never sent: nothing was debited
  } else {
    routeToResolution(orderId);     // the money MAY have moved: verify, never offer to pay again
  }
}
```

This is the call, not a checkout. An app that sells also records the debt before the debit, verifies an uncertain debit and recovers at the next launch; those engines are app-specific, live downstream, and must keep the invariants in [Money Path](17-money-path.md). Read it before you sell anything.

---

## Gating a Feature Behind a Flag

Set `config.FLAGS_URL` (empty = no flag service, every feature on), then:

```javascript
import { flagsBehavior } from '../../utils/behaviors/flags';

Page({
  behaviors: [flagsBehavior],

  handlePay() {
    if (!this.guardFlag('checkout.pay')) {
      return; // a toast already told the customer why
    }
    // …
  },
});
```

```xml
<view wx:if="{{ _flags['home.banner'] !== false }}">…</view>
```

Compare against `false`, never for truthiness: with no cache and no network `_flags` is empty, and `!_flags['x']` would hide the feature exactly when the service is unreachable. See [Behaviors](../utils/behaviors/README.md).

---

## Pull to Refresh

```javascript
import { pullRefresh } from '../../utils/helpers/pull-refresh';

Page({
  onPullDownRefresh() {
    return pullRefresh(this, () => this.reload(), { blocked: this.data.paying });
  },
});
```

Enable it in the page's `index.json` (`"enablePullDownRefresh": true`). The spinner always stops (when the reload ends, fails, or after 10 s), stays up at least 400 ms, and a blocked page (a payment in progress) is left alone.

---

## Asking the Customer

```javascript
import { appDialog } from '../../utils/dialog';

const yes = await appDialog({
  title: 'Supprimer',
  message: 'Supprimer cette carte ?',
  confirmText: 'Supprimer',
  cancelText: 'Annuler',
  danger: true,
});
```

Resolves `true` on confirm and never rejects. A page that declares a dialog component with `id="app-dialog"` (its `show(opts)` resolving true on confirm) gets it; any other page gets `wx.showModal`.

---

## Handling a Deep Link

Add the destination to `ENTRY_ROUTES` in `app.js`:

```javascript
const ENTRY_ROUTES = {
  pages: { home: { method: 'switchTab', url: '/pages/index/index' } },
  detail: (id) => ({ method: 'navigateTo', url: `/pages/product/index?id=${encodeURIComponent(id)}` }),
};
```

An `id` (or one of its aliases in `ENTRY_ALIASES`: `ref`, `code`…) goes to `detail`; a named `page` goes to its row in `pages`. Reading the link is not your job: `app.js#handleEntry` calls `nativeService.readDeeplink(options)` and passes the params to `routeForEntry` (`utils/services/deeplink.js`). To route on your own keys, pass your alias table as `ENTRY_ROUTES.aliases`.

The params are also published as `STATE_KEYS.ENTRY_PARAMS` for a page that wants to read `qty`, `ref` or any key the link carried (`entryValue`, `quantityOf`). Test in DevTools with a compile condition whose query is `page=detail&id=42`.

---

## Adding EventBus Middleware

```javascript
// In app.js or a utility file:
const removeLogger = Bus.use(async (eventData) => {
  log.debug(`[EventLog] ${eventData.event}`, eventData.data);
});

// Auth guard example:
Bus.use(async (eventData) => {
  if (eventData.event.startsWith('purchase.') && !isAuthenticated()) {
    eventData.cancelled = true;
    log.warn('Purchase event blocked: not authenticated');
  }
});
```

---

## Creating a New Behavior

### 1. Create the file

`utils/behaviors/my-behavior.js`:

```javascript
export const myBehavior = Behavior({
  data: {
    sharedValue: '',
  },

  methods: {
    sharedMethod(arg) {
      this.setData({ sharedValue: arg });
    },
  },
});
```

### 2. Use in a page or component

```javascript
import { myBehavior } from '../../utils/behaviors/my-behavior';

Page({
  behaviors: [myBehavior],
  // Now has this.data.sharedValue and this.sharedMethod()
});
```

---

## Adding a WXS Filter

### 1. Add to `utils/wxs/filters.wxs`

```javascript
// ES5 only!
function myFilter(value) {
  if (!value) return '';
  return value.toString().toUpperCase();
}

module.exports = {
  // ...existing exports,
  myFilter: myFilter,
};
```

### 2. Use in WXML

```xml
<wxs src="../../utils/wxs/filters.wxs" module="f" />
<text>{{ f.myFilter(item.name) }}</text>
```

---

## Implementing Offline Support

```javascript
// In your page:
const app = getApp();
const { STATE_KEYS } = app.globalData;
const Bus = app.globalData.eventBus;

Page({
  data: { isOffline: false },

  onLoad() {
    this._unsubNetwork = Bus.onState(STATE_KEYS.NETWORK_CONNECTED, (connected) => {
      this.setData({ isOffline: !connected });
      if (connected) {
        this.reloadData();  // Back online — refresh
      }
    });
  },

  onUnload() {
    this._unsubNetwork?.();
  },
});
```

```xml
<view wx:if="{{ isOffline }}" class="p-2" style="background: #fff3cd; text-align: center;">
  <app-typography size="12" color="#856404">You are offline</app-typography>
</view>
```

## See Also

- [Project Architecture](02-project-architecture.md) — Understand the module structure
- [Components Overview](08-components-overview.md) — Component catalog
- [API Layer](06-api-layer.md) — HTTP client and auth details
