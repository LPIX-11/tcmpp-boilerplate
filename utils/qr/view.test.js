import { describe, it, expect } from 'vitest';
import { qrViewModel } from './view.js';

describe('qrViewModel', () => {
  it('draws every eye in three concentric layers, one module thick, and modules at high fill', () => {
    const qr = qrViewModel('EV-0MPFAUT8PP4WAFZ2OO5ROTP65ZTAZEPU');
    expect(qr).not.toBeNull();
    expect(qr.eyes).toHaveLength(3);
    const unit = 100 / qr.size;
    const eye = qr.eyes[0];
    expect(Number(eye.frame.size)).toBeCloseTo(unit * 7, 1);
    expect(Number(eye.inner.size)).toBeCloseTo(unit * 5, 1);
    expect(Number(eye.pupil.size)).toBeCloseTo(unit * 3, 1);
    expect(Number(eye.inner.left) - Number(eye.frame.left)).toBeCloseTo(unit, 1);
    expect(Number(qr.dots[0].size)).toBeCloseTo(unit * 0.92, 1);
  });

  it('is dark on white by default: no colour sweep unless an accent is asked for', () => {
    const qr = qrViewModel('EV-TEST');
    expect(qr.dots.every((d) => d.color === '#141416' || d.color === qr.dots[0].color)).toBe(true);
  });

  it('keeps every module inside the grid, in percent, whatever the version', () => {
    for (const payload of ['EV-1', 'EV-0MPFAUT8PP4WAFZ2OO5ROTP65ZTAZEPU']) {
      const qr = qrViewModel(payload);
      expect(qr).not.toBeNull();
      for (const d of qr.dots) {
        expect(Number(d.left)).toBeGreaterThanOrEqual(0);
        expect(Number(d.left) + Number(d.size)).toBeLessThanOrEqual(100.001);
        expect(Number(d.top) + Number(d.size)).toBeLessThanOrEqual(100.001);
      }
    }
  });

  it('sweeps toward an accent only when one is given', () => {
    const swept = qrViewModel('EV-TEST', '#D24317');
    expect(new Set(swept.dots.map((d) => d.color)).size).toBeGreaterThan(1);
  });

  it('answers null for an empty payload so the page shows the code as text', () => {
    expect(qrViewModel('')).toBeNull();
  });
});
