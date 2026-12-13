// ============================================================================
// ANALYTICS TRACKING MODULE
// Unified interface for reporting user interactions and events through the
// host platform's wx.reportEvent rail. Event catalog: ANALYTICS_EVENTS in
// utils/constants (one prefix per mini-program). Every call is safe:
// analytics can never throw into the app.
//
// Tracking ≠ telemetry: this feeds the host's funnel dashboards (counts);
// utils/telemetry.js ships the readable log lines support reads.
// ============================================================================

import { ANALYTICS_EVENTS } from './constants/index.js';
import { createLogger } from './logger.js';

const log = createLogger('tracking');

/**
 * Reports an analytics event to the platform.
 *
 * @param {string} eventName - The event name (from ANALYTICS_EVENTS)
 * @param {Object} [params={}] - Additional event parameters
 * @returns {boolean} True if event was sent successfully, false otherwise
 *
 * @example
 * import { reportEvent } from '../../utils/tracking';
 * import { ANALYTICS_EVENTS } from '../../utils/constants/index';
 *
 * reportEvent(ANALYTICS_EVENTS.PAYMENT_SUCCESS, { amount: 2500 });
 */
export const reportEvent = (eventName, params = {}) => {
  try {
    if (typeof wx.reportEvent === 'function') {
      wx.reportEvent('0', {
        eventName,
        ...params,
      });
      log.debug('event sent:', eventName, params);
      return true;
    }
    log.warn('wx.reportEvent not available');
    return false;
  } catch (error) {
    log.error('failed to send event:', eventName, error);
    return false;
  }
};

/**
 * Reports a page view event (one PAGE_VIEW_* constant per surface).
 *
 * @param {string} eventName - A PAGE_VIEW_* constant from ANALYTICS_EVENTS
 * @param {Object} [params={}] - Additional parameters
 * @returns {boolean} True if event was sent successfully
 */
export const reportPageView = (eventName, params = {}) => {
  return reportEvent(eventName, {
    timestamp: Date.now(),
    ...params,
  });
};

/**
 * Reports an error event for monitoring.
 *
 * @param {string} errorType - Type of error
 * @param {string} errorMessage - Error message
 * @param {Object} [context={}] - Additional context
 * @returns {boolean} True if event was sent successfully
 */
export const reportError = (errorType, errorMessage, context = {}) => {
  return reportEvent(ANALYTICS_EVENTS.ERROR_UNKNOWN, {
    error_type: errorType,
    error_message: errorMessage,
    timestamp: Date.now(),
    ...context,
  });
};
