// ============================================================================
// APP DIALOG ROUTER — the single entry point of every alert and confirmation.
//
// A page that declares a dialog component (`<app-dialog id="app-dialog" />`,
// whose `show(opts)` resolves true on confirm) gets it; a page that does not
// gets `wx.showModal` — a customer must never be stranded without an answer
// because a page forgot a registration.
//
// A question always wins over a spinner: a page that drives its own loading
// overlay through data (`_loaderVisible`, `_loaderMessage`, counted in
// `_loaderGeneration`) has it paused while the dialog is open.
//
// `app.js` hands `confirmDialog` to the SDK as its `confirm` hook, so the
// host's « transaction identique — continuer ? » prompt is asked here too.
// ============================================================================

import { createLogger } from './logger.js';

const log = createLogger('dialog');

/** The id a page gives its dialog component. */
export const DIALOG_SELECTOR = '#app-dialog';

/**
 * Hide the page's loading overlay while a dialog asks. The returned function
 * brings it back when the dialog closes — unless the page showed or hid its
 * loader in between (the generation moved), in which case the page already
 * decided what it shows.
 * @param {Object} page - the current page
 * @returns {() => void} resume
 */
const pauseLoader = (page) => {
  if (!page || !page.data || !page.data._loaderVisible || typeof page.setData !== 'function') {
    return () => {};
  }
  const generation = page._loaderGeneration;
  const message = page.data._loaderMessage;
  page.setData({ _loaderVisible: false });
  return () => {
    if (page._loaderGeneration === generation) {
      page.setData({ _loaderVisible: true, _loaderMessage: message });
    }
  };
};

/** @returns {Object|null} the page on top of the stack */
const currentPage = () => {
  const pages = (typeof getCurrentPages === 'function' && getCurrentPages()) || [];
  return pages.length ? pages[pages.length - 1] : null;
};

/**
 * The system modal, as a promise. Never rejects.
 * @param {Object} opts - see `appDialog`
 * @returns {Promise<boolean>}
 */
const systemModal = (opts) =>
  new Promise((resolve) => {
    wx.showModal({
      title: opts.title || '',
      content: opts.message || '',
      showCancel: Boolean(opts.cancelText),
      confirmText: opts.confirmText || 'OK',
      cancelText: opts.cancelText || 'Annuler',
      success: (res) => {
        const confirmed = Boolean(res && res.confirm);
        if (confirmed && opts.onConfirm) {
          opts.onConfirm();
        }
        if (!confirmed && opts.onCancel) {
          opts.onCancel();
        }
        resolve(confirmed);
      },
      fail: () => resolve(false),
    });
  });

/**
 * Show the app dialog.
 * @param {Object} [opts]
 * @param {string} [opts.title]
 * @param {string} [opts.message]
 * @param {string} [opts.confirmText='OK']
 * @param {string} [opts.cancelText=''] - empty → single-button dialog
 * @param {boolean} [opts.danger=false] - destructive confirm
 * @param {Function} [opts.onConfirm] - called synchronously in the tap context
 * @param {Function} [opts.onCancel]
 * @returns {Promise<boolean>} true when confirmed; never rejects
 */
export const appDialog = (opts = {}) => {
  const page = currentPage();
  const dialog =
    page && typeof page.selectComponent === 'function' && page.selectComponent(DIALOG_SELECTOR);

  if (dialog && typeof dialog.show === 'function') {
    const resume = pauseLoader(page);
    return Promise.resolve(dialog.show(opts)).then(
      (confirmed) => {
        resume();
        return Boolean(confirmed);
      },
      (error) => {
        resume();
        log.warn('dialog failed:', error && error.message);
        return false;
      }
    );
  }
  return systemModal(opts);
};

/**
 * A yes/no question, in the shape the SDK's `confirm` hook wants.
 * @param {string} message
 * @returns {Promise<boolean>}
 */
export const confirmDialog = (message) =>
  appDialog({ message, confirmText: 'Continuer', cancelText: 'Annuler' });

export default { appDialog, confirmDialog, DIALOG_SELECTOR };
