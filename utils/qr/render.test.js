// ============================================================================
// QR render model — the geometry the boarding pass and the shared image BOTH
// draw from. A regression here ships a pass whose shared copy scans
// differently from the one on screen.
// ============================================================================

import { describe, it, expect } from 'vitest';

import { qrRenderModel, mixHex, QR_DARK, FINDER } from './render.js';
import { qrMatrix } from './index.js';

const PAYLOAD = 'S1|RL-9K7X2A4B|2608231200|2608231404';

describe('qrRenderModel', () => {
  it('keeps the encoder’s module grid — the code itself is untouched', () => {
    const model = qrRenderModel(PAYLOAD);
    expect(model.size).toBe(qrMatrix(PAYLOAD).size);
    expect(model.finder).toBe(FINDER);
  });

  it('excludes every finder module from the dots — the eyes draw those', () => {
    const model = qrRenderModel(PAYLOAD);
    const far = model.size - FINDER;
    const inFinder = ({ row, col }) =>
      (row < FINDER && col < FINDER) ||
      (row < FINDER && col >= far) ||
      (row >= far && col < FINDER);

    expect(model.dots.some(inFinder)).toBe(false);
  });

  it('emits a dot for every dark module outside the finders, and no more', () => {
    const model = qrRenderModel(PAYLOAD);
    const matrix = qrMatrix(PAYLOAD);
    const far = model.size - FINDER;

    let expected = 0;
    for (let row = 0; row < model.size; row += 1) {
      for (let col = 0; col < model.size; col += 1) {
        const finder =
          (row < FINDER && col < FINDER) ||
          (row < FINDER && col >= far) ||
          (row >= far && col < FINDER);
        if (matrix.get(row, col) && !finder) {
          expected += 1;
        }
      }
    }

    expect(model.dots).toHaveLength(expected);
    expect(model.dots.every((dot) => matrix.get(dot.row, dot.col))).toBe(true);
  });

  it('places the three eyes on the spec’s corners — never bottom-right', () => {
    const model = qrRenderModel(PAYLOAD);
    const far = model.size - FINDER;
    expect(model.eyes).toEqual([
      { row: 0, col: 0 },
      { row: 0, col: far },
      { row: far, col: 0 },
    ]);
  });

  it('sweeps t from 0 to 1 down the diagonal, so the gradient stays in range', () => {
    const model = qrRenderModel(PAYLOAD);
    expect(model.dots.every((dot) => dot.t >= 0 && dot.t <= 1)).toBe(true);

    const topLeft = model.dots.reduce((a, b) => (a.row + a.col <= b.row + b.col ? a : b));
    const bottomRight = model.dots.reduce((a, b) => (a.row + a.col >= b.row + b.col ? a : b));
    expect(topLeft.t).toBeLessThan(bottomRight.t);
  });
});

describe('mixHex', () => {
  it('returns the endpoints untouched', () => {
    expect(mixHex('#000000', '#FFFFFF', 0)).toBe('rgb(0,0,0)');
    expect(mixHex('#000000', '#FFFFFF', 1)).toBe('rgb(255,255,255)');
  });

  it('blends the midpoint', () => {
    expect(mixHex('#000000', '#FFFFFF', 0.5)).toBe('rgb(128,128,128)');
  });

  // A bad theme payload must never break the code.
  it('falls back to the dark ink on a malformed tenant colour rather than throwing', () => {
    expect(mixHex(QR_DARK, 'not-a-colour', 1)).toBe('rgb(23,26,33)');
    expect(mixHex(QR_DARK, undefined, 1)).toBe('rgb(23,26,33)');
  });
});
