// ============================================================================
// HOME PAGE
// Demonstrates: initPromise pattern, EventBus, rootStyle binding, component
// usage, deep-link params, navigation
// ============================================================================

import { createLogger } from '../../utils/logger';
import { describeEntry } from '../../utils/services/deeplink';

const log = createLogger('home');
const app = getApp();
const { STATE_KEYS } = app.globalData;

Page({
  data: {
    isLoading: true,
    userName: '',
    showModal: false,
    /** Safe-area insets + theme, bound on the root view (published by app.js). */
    rootStyle: '',
    /** The deep-link params the host handed over, as one readable line ('' when none). */
    entryLine: '',
  },

  /**
   * Page initialization
   * Awaits app initialization before accessing shared state
   */
  async onLoad() {
    const { eventBus } = app.globalData;

    // The root style is readable before boot completes: bind it first so the
    // screen never paints under the notch, then follow its changes (a brand
    // colour resolved later).
    this.setData({ rootStyle: eventBus.getState(STATE_KEYS.ROOT_STYLE) || '' });
    this._unsubRoot = eventBus.onState(STATE_KEYS.ROOT_STYLE, (style) => {
      this.setData({ rootStyle: style || '' });
    });

    // Wait for app initialization to complete (non-blocking pattern)
    await app.globalData.initPromise;

    const userData = eventBus.getState(STATE_KEYS.USER_DATA);
    const entry = eventBus.getState(STATE_KEYS.ENTRY_PARAMS);

    this.setData({
      isLoading: false,
      userName: userData?.fullName || 'Invité',
      entryLine: entry ? describeEntry(entry) : '',
    });

    // Subscribe to user data changes (the listener receives the VALUE)
    this._unsubUser = eventBus.onState(STATE_KEYS.USER_DATA, (data) => {
      this.setData({ userName: data?.fullName || 'Invité' });
    });

    log.debug('home ready');
  },

  /**
   * Cleanup subscriptions on page unload
   */
  onUnload() {
    [this._unsubUser, this._unsubRoot].forEach((unsub) => {
      if (typeof unsub === 'function') {
        unsub();
      }
    });
  },

  // ==========================================================================
  // EVENT HANDLERS
  // ==========================================================================

  /**
   * Navigate to demo page (a tab: switchTab, not navigateTo)
   */
  handleNavigateDemo() {
    wx.switchTab({ url: '/pages/demo/index' });
  },

  /**
   * Toggle modal visibility
   */
  handleToggleModal() {
    this.setData({ showModal: !this.data.showModal });
  },

  /**
   * Close modal
   */
  handleCloseModal() {
    this.setData({ showModal: false });
  },
});
