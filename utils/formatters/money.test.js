import { describe, it, expect } from 'vitest';
import { formatXOF, formatPrice, parsePrice } from './money.js';

const NBSP = ' ';

describe('formatXOF', () => {
  it('groups thousands with a no-break space and says F', () => {
    expect(formatXOF(2000)).toBe(`2${NBSP}000${NBSP}F`);
    expect(formatXOF(1234567)).toBe(`1${NBSP}234${NBSP}567${NBSP}F`);
    expect(formatXOF(500)).toBe(`500${NBSP}F`);
  });

  it('says XOF when asked for the code', () => {
    expect(formatXOF(2000, { code: true })).toBe(`2${NBSP}000${NBSP}XOF`);
  });

  it('rounds, keeps the sign, and reads strings', () => {
    expect(formatXOF(1999.6)).toBe(`2${NBSP}000${NBSP}F`);
    expect(formatXOF(-2500)).toBe(`-2${NBSP}500${NBSP}F`);
    expect(formatXOF('3000')).toBe(`3${NBSP}000${NBSP}F`);
  });

  it('answers a dash for anything that is not a number', () => {
    expect(formatXOF(null)).toBe('—');
    expect(formatXOF(undefined)).toBe('—');
    expect(formatXOF('abc')).toBe('—');
    expect(formatXOF(NaN)).toBe('—');
  });
});

describe('formatPrice', () => {
  it('reads 0 as Gratuit, never as a payment', () => {
    expect(formatPrice(0)).toBe('Gratuit');
    expect(formatPrice('0')).toBe('Gratuit');
    expect(formatPrice(0.3)).toBe('Gratuit');
  });

  it('formats everything else as an amount, and unknown as a dash', () => {
    expect(formatPrice(2000)).toBe(`2${NBSP}000${NBSP}F`);
    expect(formatPrice(null)).toBe('—');
  });
});

describe('parsePrice', () => {
  it('reads the digits back out of a formatted amount', () => {
    expect(parsePrice(formatXOF(2000))).toBe(2000);
    expect(parsePrice('2 000 XOF')).toBe(2000);
    expect(parsePrice('')).toBe(0);
    expect(parsePrice(null)).toBe(0);
  });
});
