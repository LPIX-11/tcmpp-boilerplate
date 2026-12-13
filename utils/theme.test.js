import { describe, it, expect } from 'vitest';
import {
  shiftL,
  contrastOnBrand,
  passesBrandContrast,
  brandInk,
  inkOnBrand,
  buildThemeStyle,
} from './theme.js';

describe('shiftL', () => {
  it('darkens and lightens by lightness points, clamped', () => {
    expect(shiftL('#808080', -50)).toBe('#000000');
    expect(shiftL('#808080', 50)).toBe('#ffffff');
    expect(shiftL('#007a3d', -8)).not.toBe('#007a3d');
  });
});

describe('contrastOnBrand / passesBrandContrast', () => {
  it('rates white on a dark green as AA and white on gold as failing', () => {
    expect(contrastOnBrand('#007a3d')).toBeGreaterThan(4.5);
    expect(passesBrandContrast('#007a3d')).toBe(true);
    expect(passesBrandContrast('#d19c33')).toBe(false);
  });

  it('answers 0 for a malformed colour', () => {
    expect(contrastOnBrand('green')).toBe(0);
    expect(contrastOnBrand(null)).toBe(0);
  });
});

describe('brandInk', () => {
  it('keeps a colour that already reads as text', () => {
    expect(brandInk('#007a3d')).toBe('#007a3d');
  });

  it('darkens a pale brand until it clears AA on white, keeping the hue', () => {
    const ink = brandInk('#d19c33');
    expect(ink).not.toBe('#d19c33');
    expect(contrastOnBrand(ink)).toBeGreaterThanOrEqual(4.5);
  });

  it('answers empty on a malformed colour so the stylesheet default stands', () => {
    expect(brandInk('gold')).toBe('');
  });
});

describe('inkOnBrand', () => {
  it('is white on a dark fill and dark on a pale one', () => {
    expect(inkOnBrand('#007a3d')).toBe('#ffffff');
    expect(inkOnBrand('#f8e42f')).toBe('#15171d');
  });
});

describe('buildThemeStyle', () => {
  it('emits the four primary tokens', () => {
    const style = buildThemeStyle('#085EBD');
    expect(style).toContain('--bs-primary: #085EBD;');
    expect(style).toContain('--bs-primary-strong: #');
    expect(style).toContain('--bs-primary-soft: rgba(8,94,189,0.08);');
    expect(style).toContain('--bs-primary-ink: #085ebd;');
  });

  it('answers empty for a malformed colour so app.wxss stands', () => {
    expect(buildThemeStyle('blue')).toBe('');
    expect(buildThemeStyle(undefined)).toBe('');
  });
});
