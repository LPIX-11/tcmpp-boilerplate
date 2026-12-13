// ============================================================================
// THEME PROVIDER
//
// Turns ONE brand colour into the CSS custom properties the shell reads, so a
// white-label build (one mini-program per organisation, the colour coming
// from a tenant record or a config) never has to supply a pressed state, a
// tint or a text-safe ink by hand.
//
// Emits the boilerplate's own tokens, so every `app-` component that reads
// `var(--bs-primary, …)` follows the brand with no change:
//   --bs-primary          the colour
//   --bs-primary-strong   L-8%: the pressed state
//   --bs-primary-soft     rgba(colour, .08): selected-row tint, washes
//   --bs-primary-ink      the colour darkened until it clears AA as TEXT
//
// Usage: bind the string on a page root (app.js publishes it as ROOT_STYLE
// together with the safe-area insets):
//   <view class="page" style="{{rootStyle}}">…</view>
// ============================================================================

import { createLogger } from './logger.js';

const log = createLogger('theme');

/** WCAG AA for normal-size text. White-on-brand must clear this. */
const AA_NORMAL = 4.5;

/** Alpha of the soft tint (a wash, not a fill). */
const SOFT_ALPHA = 0.08;

/** Lightness shift, in percentage points, that produces the pressed state. */
const PRESSED_SHIFT = -8;

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

/**
 * Parse a #RRGGBB hex string into {r,g,b} 0-255.
 * @param {string} hex
 * @returns {{r:number,g:number,b:number}}
 */
const hexToRgb = (hex) => {
  const normalized = hex.replace('#', '');
  return {
    r: parseInt(normalized.substring(0, 2), 16),
    g: parseInt(normalized.substring(2, 4), 16),
    b: parseInt(normalized.substring(4, 6), 16),
  };
};

/**
 * Format {r,g,b} back to #RRGGBB.
 * @param {{r:number,g:number,b:number}} rgb
 * @returns {string}
 */
const rgbToHex = ({ r, g, b }) => {
  const toHex = (n) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
};

/**
 * Convert RGB (0-255) to HSL (h=0-360, s/l=0-100).
 * @param {{r:number,g:number,b:number}} rgb
 * @returns {{h:number,s:number,l:number}}
 */
const rgbToHsl = ({ r, g, b }) => {
  const rN = r / 255;
  const gN = g / 255;
  const bN = b / 255;
  const max = Math.max(rN, gN, bN);
  const min = Math.min(rN, gN, bN);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rN:
        h = (gN - bN) / d + (gN < bN ? 6 : 0);
        break;
      case gN:
        h = (bN - rN) / d + 2;
        break;
      default:
        h = (rN - gN) / d + 4;
        break;
    }
    h /= 6;
  }

  return { h: h * 360, s: s * 100, l: l * 100 };
};

/**
 * Convert HSL (h=0-360, s/l=0-100) to RGB (0-255).
 * @param {{h:number,s:number,l:number}} hsl
 * @returns {{r:number,g:number,b:number}}
 */
const hslToRgb = ({ h, s, l }) => {
  const sN = s / 100;
  const lN = l / 100;
  const hN = h / 360;

  const hue2rgb = (p, q, t) => {
    let tN = t;
    if (tN < 0) {
      tN += 1;
    }
    if (tN > 1) {
      tN -= 1;
    }
    if (tN < 1 / 6) {
      return p + (q - p) * 6 * tN;
    }
    if (tN < 1 / 2) {
      return q;
    }
    if (tN < 2 / 3) {
      return p + (q - p) * (2 / 3 - tN) * 6;
    }
    return p;
  };

  if (sN === 0) {
    return { r: lN * 255, g: lN * 255, b: lN * 255 };
  }

  const q = lN < 0.5 ? lN * (1 + sN) : lN + sN - lN * sN;
  const p = 2 * lN - q;
  return {
    r: hue2rgb(p, q, hN + 1 / 3) * 255,
    g: hue2rgb(p, q, hN) * 255,
    b: hue2rgb(p, q, hN - 1 / 3) * 255,
  };
};

/**
 * Shift a hex colour's lightness by N percentage points (negative = darker).
 * @param {string} hex - "#RRGGBB"
 * @param {number} amount - -100..100
 * @returns {string} hex
 */
export const shiftL = (hex, amount) => {
  const hsl = rgbToHsl(hexToRgb(hex));
  return rgbToHex(hslToRgb({ ...hsl, l: Math.max(0, Math.min(100, hsl.l + amount)) }));
};

/**
 * WCAG relative luminance of a hex colour.
 * @param {string} hex - "#RRGGBB"
 * @returns {number} 0..1
 */
const luminance = (hex) => {
  const { r, g, b } = hexToRgb(hex);
  const channel = (value) => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};

/**
 * Contrast ratio of WHITE text on a brand fill — the check the CTA, the
 * brand mark and every selected chrome element depend on.
 *
 * The app only reports: refusing to boot over a colour an operator already
 * saved would be worse than rendering it.
 *
 * @param {string} hex - "#RRGGBB" brand colour
 * @returns {number} contrast ratio (1..21), 0 when the hex is malformed
 */
export const contrastOnBrand = (hex) => {
  if (!HEX_RE.test(String(hex || ''))) {
    return 0;
  }
  const l = luminance(hex);
  return 1.05 / (l + 0.05);
};

/**
 * Whether white text clears WCAG AA on this brand fill.
 * @param {string} hex - "#RRGGBB"
 * @returns {boolean}
 */
export const passesBrandContrast = (hex) => contrastOnBrand(hex) >= AA_NORMAL;

/** Lightness step used to find an AA ink, in percentage points. */
const INK_STEP = -6;
/** Enough steps to reach black from any lightness. */
const INK_MAX_STEPS = 16;

/**
 * The brand colour as TEXT on white: darkened in small steps until it
 * clears AA. White-on-colour and colour-on-white share one ratio, so a brand
 * that floods a button legibly also reads as a word; a pale brand (a gold,
 * a sky blue) keeps its hue and loses lightness until it does. Malformed
 * input answers '' so a stylesheet default stands.
 * @param {string} hex - "#RRGGBB"
 * @returns {string} "#rrggbb" or ''
 */
export const brandInk = (hex) => {
  if (!HEX_RE.test(String(hex || ''))) {
    return '';
  }
  let colour = hex;
  for (let i = 0; i < INK_MAX_STEPS && contrastOnBrand(colour) < AA_NORMAL; i += 1) {
    colour = shiftL(colour, INK_STEP);
  }
  return colour.toLowerCase();
};

/**
 * The ink that reads on a brand fill: white, or the dark ink on a pale brand.
 * Components with style isolation cannot read a page's CSS variables, so
 * they ask for this value and inline it (see custom-tab-bar).
 * @param {string} hex - "#RRGGBB"
 * @param {number} [floor=3.2] - the contrast below which white gives way
 * @returns {string} '#ffffff' or a dark ink
 */
export const inkOnBrand = (hex, floor = 3.2) =>
  contrastOnBrand(hex) >= floor ? '#ffffff' : '#15171d';

/**
 * Build the inline style string for a page root view.
 *
 * @param {string} primaryColor - "#RRGGBB" brand colour
 * @returns {string} inline style attribute value ('' falls back to app.wxss)
 */
export const buildThemeStyle = (primaryColor) => {
  if (!HEX_RE.test(String(primaryColor || ''))) {
    log.warn('invalid primaryColor, falling back to the baked default:', primaryColor);
    return '';
  }

  const { r, g, b } = hexToRgb(primaryColor);
  const rgbStr = `${Math.round(r)},${Math.round(g)},${Math.round(b)}`;

  if (!passesBrandContrast(primaryColor)) {
    // Not fatal, but it means white-on-brand CTAs are below AA for this
    // colour. Surfaced here because the MP is where it becomes visible.
    log.warn(
      'brand colour fails AA for white text:',
      primaryColor,
      `${contrastOnBrand(primaryColor).toFixed(2)}:1`
    );
  }

  return [
    `--bs-primary: ${primaryColor};`,
    `--bs-primary-strong: ${shiftL(primaryColor, PRESSED_SHIFT)};`,
    `--bs-primary-soft: rgba(${rgbStr},${SOFT_ALPHA});`,
    `--bs-primary-ink: ${brandInk(primaryColor)};`,
  ].join(' ');
};
