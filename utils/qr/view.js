// ============================================================================
// QR VIEW MODEL — module geometry → percent-positioned WXML nodes.
//
// WXML cannot host an SVG, and a canvas would have to be redrawn on every
// state change, so the code renders as absolutely-positioned views: one per
// dark module, plus three squircle eyes for the finder patterns.
//
// Percent units mean the same model scales to any card width without
// recomputing — and the caller never has to know the QR version.
// ============================================================================

import { qrRenderModel, mixHex, QR_DARK } from './render.js';

/** Module fill as a share of one cell — high, so the code keeps its ink;
 *  the rounding, not a gap, is what softens it (DESIGN §3.4). */
const DOT_FILL = 0.92;

/**
 * Build everything a WXML template needs to draw one code.
 *
 * @param {string} payload - the string to encode (an event code is the bare code)
 * @param {string} [accent] - '#RRGGBB' the gradient sweeps toward; defaults to
 *   a flat dark code, which is always the safest thing to scan
 * @returns {{size: number, unit: string, dots: Array<Object>, eyes: Array<Object>}|null}
 *   `eyes` carry three concentric layers in percent of the grid: `frame`
 *   (7 modules, dark), `inner` (5 modules, white) and `pupil` (3 modules,
 *   dark) — a finder pattern a scanner can lock onto needs a FULL-module
 *   ring, never a hairline border
 *   null when the payload cannot be encoded, so the caller shows the code as
 *   text rather than an empty square
 */
export const qrViewModel = (payload, accent) => {
  const text = String(payload || '').trim();
  if (!text) {
    return null;
  }

  let model;
  try {
    model = qrRenderModel(text);
  } catch (err) {
    return null;
  }

  const unit = 100 / model.size;
  const inset = (unit * (1 - DOT_FILL)) / 2;

  const dots = model.dots.map((d, i) => ({
    k: `d${i}`,
    left: (d.col * unit + inset).toFixed(3),
    top: (d.row * unit + inset).toFixed(3),
    size: (unit * DOT_FILL).toFixed(3),
    color: accent ? mixHex(QR_DARK, accent, d.t) : QR_DARK,
  }));

  const layer = (e, offset, modules) => ({
    left: ((e.col + offset) * unit).toFixed(3),
    top: ((e.row + offset) * unit).toFixed(3),
    size: (unit * modules).toFixed(3),
  });
  const eyes = model.eyes.map((e, i) => ({
    k: `e${i}`,
    ...layer(e, 0, model.finder),
    frame: layer(e, 0, model.finder),
    inner: layer(e, 1, model.finder - 2),
    pupil: layer(e, 2, model.finder - 4),
  }));

  return { size: model.size, unit: unit.toFixed(3), dots, eyes };
};
