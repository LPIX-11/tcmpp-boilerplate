// ============================================================================
// SAFE AREA
//
// `app.json` sets `navigationStyle: "custom"`, which means the mini-program
// paints from the very top of the screen — under the status bar and under a
// notch or punch-hole. Every top bar must therefore reserve the inset itself,
// or the first row of a screen sits beneath the clock.
//
// The inset is measured from the RUNTIME rather than guessed: the sister MP
// hardcodes `padding-top: 64rpx` (≈33px), which is close enough on an older
// Android and visibly short on any notched iPhone, where the status bar is
// 44–59px. A guess here is a bug that only shows up on the devices customers
// actually hold.
//
// CSS `env(safe-area-inset-*)` is declared as a fallback in app.wxss, but the
// JS values win because `env()` support is uneven across mini-program
// webviews — and on the top inset especially it is the less reliable of the
// two.
// ============================================================================

/** Nothing sane exceeds this; a larger reading means we misread the runtime. */
const MAX_INSET_PX = 120;

/**
 * Clamp one reading to a believable pixel inset.
 * @param {*} value
 * @returns {number} 0 when the value is unusable
 */
const sane = (value) => {
  const n = Number(value);
  if (!isFinite(n) || n <= 0) {
    return 0;
  }
  return Math.min(Math.round(n), MAX_INSET_PX);
};

/**
 * Read the top and bottom insets, in px.
 *
 * Top prefers `statusBarHeight` — the value the runtime is most consistent
 * about. Bottom is the gap the home indicator leaves below the safe area,
 * which only exists on gesture-navigation devices.
 *
 * @param {Object} [info] - a `wx.getSystemInfoSync()` result; injected for tests
 * @returns {{top: number, bottom: number}} px
 */
export const safeAreaMetrics = (info) => {
  let sys = info;
  if (!sys) {
    try {
      sys = typeof wx !== 'undefined' && wx.getSystemInfoSync ? wx.getSystemInfoSync() : null;
    } catch (err) {
      sys = null;
    }
  }
  if (!sys) {
    return { top: 0, bottom: 0 };
  }

  const area = sys.safeArea || null;
  const top = sane(sys.statusBarHeight !== undefined ? sys.statusBarHeight : area && area.top);

  let bottom = 0;
  if (area && sys.screenHeight !== undefined && area.bottom !== undefined) {
    bottom = sane(sys.screenHeight - area.bottom);
  }

  return { top, bottom };
};

/** Breathing room between a top bar's last item and the host capsule, px. */
const CAPSULE_GAP_PX = 8;

/** The design gutter (36rpx), in px for a given screen width. */
const gutterPx = (screenWidth) => Math.round((36 * (Number(screenWidth) || 375)) / 750);

/**
 * One synchronous runtime read, null when the API is absent or throws.
 * @param {string} name - a `wx` method taking no argument
 * @returns {Object|null}
 */
const readRuntime = (name) => {
  try {
    return typeof wx !== 'undefined' && typeof wx[name] === 'function' ? wx[name]() : null;
  } catch (err) {
    return null;
  }
};

/**
 * How much of a top bar's right side the host's « … » / « X » capsule takes.
 *
 * With `navigationStyle: "custom"` the host still paints its capsule over
 * the top right of every page, so anything a top bar puts on its right end
 * (a chip, a count) lands under it unless the bar reserves that width. The
 * width is measured, never guessed: hosts and devices place the capsule
 * differently. No capsule reported → the ordinary gutter.
 *
 * @param {Object} [info] - a `wx.getSystemInfoSync()` result; injected for tests
 * @param {Object} [rect] - a `wx.getMenuButtonBoundingClientRect()` result; injected for tests
 * @returns {number} px to pad on the right of a top bar
 */
export const topbarRightInset = (info, rect) => {
  const sys = info || readRuntime('getSystemInfoSync');
  const capsule = rect || readRuntime('getMenuButtonBoundingClientRect');
  const width = Number(sys && (sys.windowWidth || sys.screenWidth)) || 0;
  const left = Number(capsule && capsule.left);
  if (!width || !isFinite(left) || left <= 0 || left >= width) {
    return gutterPx(width);
  }
  const inset = Math.round(width - left + CAPSULE_GAP_PX);
  return Math.max(gutterPx(width), Math.min(inset, Math.round(width / 2)));
};

/**
 * The inline custom properties every page root carries.
 *
 * Emitted in px because that is what the runtime measures in; the rest of the
 * design is rpx, and the two mix without trouble inside `calc()`.
 *
 * @param {{top: number, bottom: number, right?: number}} [metrics] - defaults to a live read
 * @returns {string} inline style attribute value
 */
export const safeAreaStyle = (metrics) => {
  const { top, bottom } = metrics || safeAreaMetrics();
  const right = metrics && metrics.right !== undefined ? metrics.right : topbarRightInset();
  return `--safe-top: ${top}px; --safe-bottom: ${bottom}px; --topbar-right: ${right}px;`;
};
