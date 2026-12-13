/**
 * Nav Bar Component
 * Custom navigation bar with safe area handling, back button, and title.
 * Reads the runtime's insets (utils/safe-area.js) to sit below the notch and
 * reserves the width of the host's « … » / « X » capsule on its right, so
 * nothing a bar puts there lands under it.
 *
 * @example
 * <app-nav-bar title="Settings" showBack />
 *
 * @property {string} title - Navigation bar title text
 * @property {boolean} showBack - Show back arrow (default: true)
 * @property {boolean} transparent - Use transparent background
 */
import { safeAreaMetrics, topbarRightInset } from '../../../utils/safe-area';

Component({
  properties: {
    title: { type: String, value: '' },
    showBack: { type: Boolean, value: true },
    transparent: { type: Boolean, value: false },
  },

  data: {
    statusBarHeight: 0,
    navHeight: 44,
    /** px kept free on the right for the host capsule. */
    rightInset: 0,
  },

  lifetimes: {
    attached() {
      this.setData({
        statusBarHeight: safeAreaMetrics().top || 20,
        rightInset: topbarRightInset(),
      });
    },
  },

  methods: {
    goBack() {
      const pages = getCurrentPages();
      if (pages.length > 1) {
        wx.navigateBack();
      }
    },
  },
});
