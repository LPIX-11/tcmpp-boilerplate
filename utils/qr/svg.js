// ============================================================================
// QR AS ONE IMAGE — the rolling code's renderer.
//
// The dots view model (`view.js`) draws a code as ~400 positioned views. Fine
// for a code painted once; a code repainted every 15 seconds on a low-end
// phone inside the host app is a different budget. So the rolling pass
// renders the SAME geometry as ONE `<image>`: an SVG, base64 data URI (an
// SVG in `<image>` MUST be base64 on the device — platform doc gotcha), rounded
// modules and the three full-module eyes exactly as `view.js` draws them.
// Each refresh is then one string in one `setData`, and the dots view stays
// as the fallback the page switches to when the image fails to load.
//
// Dark on white, always (DESIGN §3.4): a flat code is the safest thing to
// scan. The INK may be a brand colour darkened to scanner contrast and the
// MODULES may take another shape (`opts.shape`): the finder patterns keep
// their full-module frame in every shape, so a
// scanner locks on the same three eyes it always did.
// ============================================================================

import { qrRenderModel, QR_DARK } from './render.js';

/** Module fill as a share of one cell (view.js uses the same). */
const DOT_FILL = 0.92;
/** Corner radius of a module, in cells. */
const DOT_RADIUS = 0.28;

/**
 * Base64 of an ASCII string with the runtime's own encoder (no btoa here).
 * @param {string} ascii
 * @returns {string}
 */
const base64Ascii = (ascii) => {
  const bytes = new Uint8Array(ascii.length);
  for (let i = 0; i < ascii.length; i += 1) {
    bytes[i] = ascii.charCodeAt(i) & 0xff;
  }
  return wx.arrayBufferToBase64(bytes.buffer);
};

/** Round the few numbers an SVG attribute needs. */
const n2 = (v) => Number(v.toFixed(2));

/**
 * Merge dark modules into bars along one axis.
 * @param {Set<string>} dark - "row,col" keys
 * @param {number} size
 * @param {boolean} vertical
 * @returns {string} rects
 */
const bars = (dark, size, vertical) => {
  let out = '';
  for (let a = 0; a < size; a += 1) {
    let start = -1;
    for (let b = 0; b <= size; b += 1) {
      const on = b < size && dark.has(vertical ? `${b},${a}` : `${a},${b}`);
      if (on && start < 0) {
        start = b;
      }
      if (!on && start >= 0) {
        const len = b - start;
        out += vertical
          ? `<rect x="${n2(a + 0.1)}" y="${n2(start + 0.06)}" width="0.8" height="${n2(len - 0.12)}" rx="0.4"/>`
          : `<rect x="${n2(start + 0.06)}" y="${n2(a + 0.1)}" width="${n2(len - 0.12)}" height="0.8" rx="0.4"/>`;
        start = -1;
      }
    }
  }
  return out;
};

/**
 * The modules of a code in one grammar.
 * @param {{size: number, dots: {row: number, col: number}[]}} model
 * @param {string} shape
 * @returns {string} SVG fragments in module space
 */
const modules = (model, shape) => {
  if (shape === 'vbar' || shape === 'hbar') {
    const dark = new Set(model.dots.map((d) => `${d.row},${d.col}`));
    return bars(dark, model.size, shape === 'vbar');
  }
  const inset = n2((1 - DOT_FILL) / 2);
  const side = n2(DOT_FILL);
  return model.dots
    .map((d) => {
      const x = d.col;
      const y = d.row;
      if (shape === 'square') {
        return `<rect x="${x}" y="${y}" width="1.02" height="1.02"/>`;
      }
      if (shape === 'dot') {
        return `<circle cx="${n2(x + 0.5)}" cy="${n2(y + 0.5)}" r="0.46"/>`;
      }
      if (shape === 'leaf') {
        return `<path d="M${n2(x + 0.5)} ${y}H${x + 1}V${n2(y + 0.5)}A.5 .5 0 0 1 ${n2(x + 0.5)} ${y + 1}H${x}V${n2(y + 0.5)}A.5 .5 0 0 1 ${n2(x + 0.5)} ${y}Z"/>`;
      }
      return `<rect x="${n2(x + inset)}" y="${n2(y + inset)}" width="${side}" height="${side}" rx="${DOT_RADIUS}"/>`;
    })
    .join('');
};

/**
 * One finder pattern: frame, white inner, pupil, as three full-module layers.
 * @param {{row: number, col: number}} e
 * @param {number} f - modules per side
 * @param {string} eye - 'soft' | 'square' | 'circle'
 * @param {string} ink
 * @returns {string}
 */
const finder = (e, f, eye, ink) => {
  if (eye === 'circle') {
    const c = n2(e.col + f / 2);
    const r = n2(e.row + f / 2);
    return (
      `<circle cx="${c}" cy="${r}" r="${n2(f / 2)}"/>` +
      `<circle cx="${c}" cy="${r}" r="${n2(f / 2 - 1)}" fill="#fff"/>` +
      `<circle cx="${c}" cy="${r}" r="${n2(f / 2 - 2)}" fill="${ink}"/>`
    );
  }
  const soft = eye !== 'square';
  const r1 = soft ? 1.8 : 0.35;
  const r2 = soft ? 1.1 : 0.2;
  const r3 = soft ? 1.5 : 0.3;
  return (
    `<rect x="${e.col}" y="${e.row}" width="${f}" height="${f}" rx="${r1}"/>` +
    `<rect x="${e.col + 1}" y="${e.row + 1}" width="${f - 2}" height="${f - 2}" rx="${r2}" fill="#fff"/>` +
    `<rect x="${e.col + 2}" y="${e.row + 2}" width="${f - 4}" height="${f - 4}" rx="${r3}"/>`
  );
};

/** Only a plain hex colour may be an ink: anything else is the dark default. */
const HEX_RE = /^#[0-9a-f]{6}$/i;

/** Payloads longer than this are drawn in square modules (the v3 grid's capacity). */
export const DENSE_FROM = 42;

/**
 * The SVG markup of a code.
 * @param {string} payload
 * @param {{ink?: string, shape?: string, eye?: string}} [opts] - the ink colour
 *   (dark by default), the module shape, the eye style
 * @returns {string} '' when the payload cannot be encoded
 */
export const qrSvg = (payload, opts = {}) => {
  const text = String(payload || '').trim();
  if (!text) {
    return '';
  }
  let model;
  try {
    model = qrRenderModel(text);
  } catch (err) {
    return '';
  }
  const ink = HEX_RE.test(String(opts.ink || '')) ? opts.ink : QR_DARK;
  // A DENSE code is drawn in plain square modules, whatever shape was asked:
  // a 76-character payload is a 37-module grid where a 42-character one was
  // 29, and shaped modules (dots, bars, rounds) then stop decoding at pass
  // size (measured with an independent reader). The code keeps its ink and
  // its eyes; the scanner keeps its read.
  const dense = String(payload || '').length > DENSE_FROM;
  const shape = dense ? 'square' : opts.shape || 'round';
  const eye = opts.eye || 'soft';
  const eyes = model.eyes.map((e) => finder(e, model.finder, eye, ink)).join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${model.size} ${model.size}" shape-rendering="geometricPrecision">` +
    `<rect width="${model.size}" height="${model.size}" fill="#fff"/>` +
    `<g fill="${ink}">${modules(model, shape)}</g>` +
    `<g fill="${ink}">${eyes}</g>` +
    `</svg>`
  );
};

/**
 * The code as a base64 SVG data URI for an `<image>`.
 * @param {string} payload
 * @param {{ink?: string, shape?: string, eye?: string}} [opts]
 * @returns {string} '' when the payload cannot be encoded
 */
export const qrSvgDataUri = (payload, opts) => {
  const svg = qrSvg(payload, opts);
  return svg ? `data:image/svg+xml;base64,${base64Ascii(svg)}` : '';
};

export default { qrSvg, qrSvgDataUri };
