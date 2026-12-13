// ============================================================================
// QR RENDER MODEL
//
// Geometry + colour for the styled QR, shared by the two surfaces that draw
// it: the boarding pass on screen (absolutely-positioned WXML dots) and the
// shareable ticket image (canvas arcs). Both MUST draw the same code — a
// divergence here would ship a pass whose shared copy scans differently from
// the one in the traveller's hand.
//
// Finder modules are excluded from the dot list: the three squircle eyes
// render them instead (DESIGN.md §4.9).
// ============================================================================

import { qrMatrix } from './index.js';

/**
 * Mirrors --text-strong. Neither inline styles nor canvas fillStyle can read
 * a CSS variable, so the gradient's dark endpoint is a literal for both
 * renderers — keep it in step with app.wxss.
 */
const QR_DARK = '#171A21';

/** Modules per side of a finder pattern — fixed by the QR spec. */
const FINDER = 7;

const RGB_MAX = 255;
const HEX_RADIX = 16;

/**
 * Parse a `#RRGGBB` colour into its channels, falling back to QR_DARK when
 * the input is malformed (a bad tenant colour must never break the code).
 *
 * @param {string} hex - colour in `#RRGGBB` form
 * @returns {number[]} `[r, g, b]`, each 0–255
 */
const hexToRgb = (hex) => {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  const value = parseInt(match ? match[1] : QR_DARK.slice(1), HEX_RADIX);
  return [(value >> 16) & RGB_MAX, (value >> 8) & RGB_MAX, value & RGB_MAX];
};

/**
 * Blend two hex colours.
 *
 * @param {string} from - start colour, `#RRGGBB`
 * @param {string} to - end colour, `#RRGGBB`
 * @param {number} t - position along the blend, 0–1
 * @returns {string} `rgb(r,g,b)` — accepted by both WXSS and canvas fillStyle
 */
const mixHex = (from, to, t) => {
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  const mixed = a.map((channel, i) => Math.round(channel + (b[i] - channel) * t));
  return `rgb(${mixed[0]},${mixed[1]},${mixed[2]})`;
};

/**
 * Encode a payload into drawable QR geometry, in module coordinates so each
 * renderer can scale it to its own units (percent on screen, pixels on
 * canvas).
 *
 * `t` runs 0→1 along the top-left → bottom-right diagonal and drives the
 * dark→tenant gradient sweep.
 *
 * @param {string} payload - the string to encode (S1 payload or bare reference)
 * @returns {{size: number, finder: number, dots: {row: number, col: number, t: number}[],
 *   eyes: {row: number, col: number}[]}} module-space render model
 */
const qrRenderModel = (payload) => {
  const matrix = qrMatrix(payload);
  const size = matrix.size;
  const far = size - FINDER;
  const inFinder = (row, col) =>
    (row < FINDER && col < FINDER) || (row < FINDER && col >= far) || (row >= far && col < FINDER);

  const diagonal = 2 * (size - 1);
  const dots = [];
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (!matrix.get(row, col) || inFinder(row, col)) {
        continue;
      }
      dots.push({ row, col, t: (row + col) / diagonal });
    }
  }

  return {
    size,
    finder: FINDER,
    dots,
    eyes: [
      { row: 0, col: 0 },
      { row: 0, col: far },
      { row: far, col: 0 },
    ],
  };
};

export { qrRenderModel, mixHex, QR_DARK, FINDER };
