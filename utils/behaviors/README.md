# Behaviors

Shared Behavior() mixins for pages and components.

## Available Behaviors

### loadingBehavior (`loading.js`)

Provides loading and error state management.

**Data:** `isLoading`, `hasError`, `errorMessage`
**Methods:** `withLoading(fn, options?)`, `setError(msg)`, `clearError()`

```javascript
import { loadingBehavior } from '../../utils/behaviors/loading';

Page({
  behaviors: [loadingBehavior],
  async onLoad() {
    await this.withLoading(async () => {
      const data = await fetchData();
      this.setData({ items: data });
    });
  },
});
```

### flagsBehavior (`flags.js`)

Injects the remote feature flags (`utils/services/flags.js`) into a page, because WXML cannot call functions.

**Data:** `_flags` (`{key: boolean}`), `_maintenance` (`{active, title, message}`)
**Methods:** `guardFlag(key)` — `true` when the action may proceed, otherwise a toast with the maintenance or off message

```javascript
import { flagsBehavior } from '../../utils/behaviors/flags';

Page({
  behaviors: [flagsBehavior],
  handlePay() {
    if (!this.guardFlag('checkout.pay')) return;
  },
});
```

```xml
<view wx:if="{{ _flags['home.banner'] !== false }}">…</view>   <!-- show -->
<view wx:if="{{ _flags['checkout.pay'] === false }}">…</view>  <!-- mute -->
```

**Fail-open in the template**: compare against `false`, never for truthiness. With no cache and no network `_flags` is empty, so `!_flags['x']` would hide the feature exactly when the service is unreachable. Only a blob that reached the device can switch anything off.

The page re-reads on every show and the moment a new blob lands. Bind `_maintenance.active` on the screens that sell only: a screen showing something the customer already owns, or a payment resolution, never shows maintenance. With no `config.FLAGS_URL` nothing is requested and every flag reads on.

## See Also

- [Behaviors Guide](../../docs/11-behaviors-guide.md) — Full documentation
- [Recipes: Creating a New Behavior](../../docs/14-recipes.md#creating-a-new-behavior)
