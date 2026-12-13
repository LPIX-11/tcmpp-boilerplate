// ============================================================================
// DEMO PAGE
// Demonstrates: stepper, modal, EventBus helpers, WXS filters, Behavior,
// lifecycle, the scannable QR, formatters, the DEV / SIMULATE switches
// ============================================================================

import { createPageHelpers, showToast } from '../../utils/helpers/page';
import { loadingBehavior } from '../../utils/behaviors/loading';
import { qrSvgDataUri } from '../../utils/qr/svg';
import { formatXOF, formatCardDate } from '../../utils/formatters/index';
import { config } from '../../utils/config';

const app = getApp();
const { STATE_KEYS } = app.globalData;

/** The sample code the QR card encodes (a 13-char reference fits version 1). */
const SAMPLE_CODE = 'BI-2026X7K9Q4';

Page({
  behaviors: [loadingBehavior],

  data: {
    /** Safe-area insets + theme, bound on the root view (published by app.js). */
    rootStyle: '',

    // Stepper state
    steps: ['Détails', 'Vérification', 'Confirmation'],
    currentStep: 0,

    // Modal state
    showBottomSheet: false,

    // Loading state (from EventBus via helpers)
    userName: '',

    // Button loading demo
    isSubmitting: false,

    // WXS demo data
    sampleDate: '2024-12-15T10:30:00Z',
    samplePrice: 2500,
    sampleText: 'Un long texte que le filtre WXS tronque pour l’affichage dans une carte étroite',
    sampleStatus: 'active',

    // Formatters (JS side, French, hand-rolled — no Intl)
    formattedPrice: formatXOF(2500),
    formattedDate: formatCardDate('2026-09-05T19:00:00'),

    // QR demo: one <image> (base64 SVG), scannable, dark on white
    qrCode: SAMPLE_CODE,
    qrSrc: qrSvgDataUri(SAMPLE_CODE),

    // Build flags, so the walk in DevTools says what is real and what is faked
    devLabel: config.DEV
      ? config.SIMULATE
        ? 'DEV · plugins simulés'
        : 'DEV · plugins réels'
      : 'PROD',

    // Behavior demo data
    behaviorResult: '',

    // A deep link may land here with ?id=…
    entryId: '',
  },

  /**
   * Page initialization
   * @param {Object} query - `{id}` when a deep link named one
   */
  async onLoad(query) {
    const { eventBus } = app.globalData;
    this.setData({
      rootStyle: eventBus.getState(STATE_KEYS.ROOT_STYLE) || '',
      entryId: (query && query.id) || '',
    });
    this._unsubRoot = eventBus.onState(STATE_KEYS.ROOT_STYLE, (style) => {
      this.setData({ rootStyle: style || '' });
    });

    await app.globalData.initPromise;

    // Setup EventBus helpers for automatic state sync
    this._helpers = createPageHelpers(this, {
      userName: STATE_KEYS.USER_NAME,
    });
    this._helpers.subscribe();
    this._helpers.loadInitial();
  },

  /**
   * Cleanup on page unload
   */
  onUnload() {
    if (this._helpers) {
      this._helpers.unsubscribe();
    }
    if (typeof this._unsubRoot === 'function') {
      this._unsubRoot();
    }
  },

  // ==========================================================================
  // STEPPER HANDLERS
  // ==========================================================================

  handleStepChange(e) {
    const { index } = e.detail;
    this.setData({ currentStep: index });
  },

  handleNextStep() {
    const { currentStep, steps } = this.data;
    if (currentStep < steps.length - 1) {
      this.setData({ currentStep: currentStep + 1 });
    }
  },

  handlePrevStep() {
    const { currentStep } = this.data;
    if (currentStep > 0) {
      this.setData({ currentStep: currentStep - 1 });
    }
  },

  // ==========================================================================
  // MODAL HANDLERS
  // ==========================================================================

  handleOpenBottomSheet() {
    this.setData({ showBottomSheet: true });
  },

  handleCloseBottomSheet() {
    this.setData({ showBottomSheet: false });
  },

  // ==========================================================================
  // BUTTON DEMO HANDLERS
  // ==========================================================================

  handleSubmit() {
    this.setData({ isSubmitting: true });

    // Simulate async operation
    setTimeout(() => {
      this.setData({ isSubmitting: false });
      showToast('Action terminée', 'success');
    }, 2000);
  },

  // ==========================================================================
  // BEHAVIOR DEMO HANDLERS
  // ==========================================================================

  /**
   * Demonstrates the loadingBehavior's withLoading() method.
   * Automatically manages isLoading/hasError/errorMessage state.
   */
  handleBehaviorDemo() {
    this.withLoading(
      async () => {
        // Simulate an async operation (e.g., API call)
        await new Promise((resolve) => setTimeout(resolve, 1500));
        this.setData({ behaviorResult: 'Données chargées via le Behavior !' });
      },
      { loadingText: 'Chargement…' }
    );
  },

  /**
   * Demonstrates the loadingBehavior's error handling.
   */
  handleBehaviorError() {
    this.withLoading(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      throw new Error('Erreur simulée depuis la démo du Behavior');
    });
  },
});
