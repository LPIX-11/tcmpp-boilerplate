// ============================================================================
// CUSTOM TAB BAR
//
// Rendered by the runtime on every tab page (app.json `tabBar.custom`). It is
// a component, so page CSS variables do NOT reach it — the brand colour is
// read from the Bus (ROOT_STYLE carries --bs-primary) instead of inherited,
// and the safe-area inset is measured here rather than taken from the page.
//
// The native `tabBar.list` in app.json must hold every tab page (switchTab
// refuses a page that is not listed); THIS list decides what is painted, so
// a tab can appear or vanish at runtime (a role-gated screen) with no
// reLaunch: edit `list` through setData.
// ============================================================================

import { Bus } from '../utils/event/index';
import { safeAreaMetrics } from '../utils/safe-area';
import { inkOnBrand } from '../utils/theme';

const STATE_ROOT_STYLE = 'root.style';

/** The tabs, in order. `pagePath` must be in app.json's tabBar.list. */
const TABS = [
  { pagePath: '/pages/index/index', text: 'Accueil', icon: 'home' },
  { pagePath: '/pages/demo/index', text: 'Démo', icon: 'grid' },
];

/** Gap kept below the labels when a gesture bar is present, in px. */
const BAR_EDGE_PX = 10;

/** Bottom padding on a device with no gesture bar, in px. */
const NO_INSET_EDGE_PX = 22;

/**
 * The brand colour out of the published root style (`--bs-primary: #…;`).
 * @param {string} rootStyle
 * @returns {string} '' when absent
 */
const brandOf = (rootStyle) => {
  const m = /--bs-primary:\s*(#[0-9a-fA-F]{6})/.exec(String(rootStyle || ''));
  return m ? m[1] : '';
};

Component({
  data: {
    selected: 0,
    /** Slid away while a page owns the whole screen (a scanner, a takeover). */
    hidden: false,
    /** The active pill's fill: the brand colour, and the ink that reads on it. */
    brandFill: '',
    onBrand: '#ffffff',
    /**
     * Bottom padding, in px. Derived HERE rather than inherited: component
     * style isolation means the page root's --safe-bottom does not reach this
     * subtree, so a var() would silently resolve to nothing and the labels
     * would sit under the gesture bar.
     */
    padBottom: NO_INSET_EDGE_PX,
    list: TABS,
  },

  attached() {
    const inset = safeAreaMetrics().bottom;
    this.setData({ padBottom: inset > 0 ? inset + BAR_EDGE_PX : NO_INSET_EDGE_PX });

    const paint = (rootStyle) => {
      const brand = brandOf(rootStyle);
      if (brand) {
        this.setData({ brandFill: brand, onBrand: inkOnBrand(brand) });
      }
    };
    paint(Bus.getState(STATE_ROOT_STYLE));
    this._unsub = Bus.onState(STATE_ROOT_STYLE, paint);
  },

  detached() {
    if (typeof this._unsub === 'function') {
      this._unsub();
    }
  },

  methods: {
    /**
     * @param {Object} e
     */
    onTap(e) {
      const { path, index } = e.currentTarget.dataset;
      if (index === this.data.selected) {
        return;
      }
      wx.switchTab({ url: path });
      this.setData({ selected: index });
    },
  },
});
