// ============================================================================
// One tap of the motor at the moments that deserve it (the slide crossing
// its threshold, a verdict, a cap reached). Never throws: a host without
// `vibrateShort` is simply silent.
// ============================================================================

/**
 * @param {'light'|'medium'|'heavy'} [type]
 * @returns {void}
 */
export const haptic = (type = 'light') => {
  if (typeof wx === 'undefined' || typeof wx.vibrateShort !== 'function') {
    return;
  }
  try {
    wx.vibrateShort({ type });
  } catch (err) {
    // A refused vibration is nothing to tell the user about.
  }
};
