// ============================================================================
// FEATURE-FLAG BEHAVIOR
// Injects _flags and _maintenance into a page.
//
// WXML cannot call functions, so the flag state has to arrive as data.
//
// USAGE:
//   import { flagsBehavior } from '../../utils/behaviors/flags';
//   Page({ behaviors: [flagsBehavior] });
//
// FAIL-OPEN IN THE TEMPLATE, the one rule to get right here. On a cold start
// with no cache and no network _flags is EMPTY, so `!_flags['x']` is true and
// would hide the feature exactly when the service is unreachable. Compare
// against `false`, never for truthiness:
//
//   show:  wx:if="{{ _flags['home.banner'] !== false }}"
//   mute:  wx:if="{{ _flags['checkout.pay'] === false }}"
//
// Only a blob that actually reached the device can switch anything off.
//
// WHO SHOWS MAINTENANCE: the screens that SELL. A screen showing something
// the customer already owns (a pass, a receipt) and a payment resolution
// never do: a customer whose money moved must keep seeing what happened to
// it. Bind `_maintenance.active` on the selling pages only.
// ============================================================================

import {
  snapshot,
  refresh,
  isOn,
  offMessage,
  getMaintenance,
  onChange,
} from '../services/flags.js';

/** Said when the console declares no message of its own. */
const OFF_FALLBACK = 'Momentanément indisponible. Réessaie plus tard.';

/** How long the explanation stays on screen (ms). */
const OFF_TOAST_MS = 2600;

export const flagsBehavior = Behavior({
  data: {
    _flags: {},
    _maintenance: { active: false, title: '', message: '' },
  },

  lifetimes: {
    attached() {
      this._loadFlags();
      this._watchFlags();
    },

    detached() {
      this._unwatchFlags();
    },
  },

  pageLifetimes: {
    show() {
      this._loadFlags();
    },
  },

  methods: {
    onLoad() {
      this._loadFlags();
      this._watchFlags();
    },

    onShow() {
      // What we already hold first, so the screen never waits on the network.
      // The refresh may be throttled; _watchFlags re-reads when a blob lands.
      this._loadFlags();
      refresh();
    },

    onUnload() {
      this._unwatchFlags();
    },

    /**
     * Guards an action behind its flag: `if (!this.guardFlag(key)) return;`.
     * The control stays tappable on purpose, because the tap is the only
     * place the customer can be told what happened.
     * @param {string} key - Registry flag key
     * @returns {boolean} True when the action may proceed.
     */
    guardFlag(key) {
      const maintenance = getMaintenance();
      if (!maintenance.active && isOn(key)) {
        return true;
      }
      wx.showToast({
        title: maintenance.message || offMessage(key) || OFF_FALLBACK,
        icon: 'none',
        duration: OFF_TOAST_MS,
      });
      return false;
    },

    /** @private */
    _loadFlags() {
      const { flags, maintenance } = snapshot();
      this.setData({ _flags: flags, _maintenance: maintenance });
    },

    /**
     * Re-reads the moment a new blob lands, so maintenance appears on the
     * fetch that carried it rather than one show later.
     * @private
     */
    _watchFlags() {
      if (this._flagsUnsub) {
        return;
      }
      this._flagsUnsub = onChange(() => this._loadFlags());
    },

    /** @private */
    _unwatchFlags() {
      if (this._flagsUnsub) {
        this._flagsUnsub();
        this._flagsUnsub = null;
      }
    },
  },
});
