import { describe, it, expect } from 'vitest';
import { isSenegalMobile, maskMsisdn, normaliseMsisdn } from './msisdn.js';

describe('normaliseMsisdn', () => {
  it('keeps the nine digits whatever the contact book wrote', () => {
    expect(normaliseMsisdn('+221 77 791 73 30')).toBe('777917330');
    expect(normaliseMsisdn('00221777917330')).toBe('777917330');
    expect(normaliseMsisdn('77-791-73-30')).toBe('777917330');
    expect(normaliseMsisdn(null)).toBe('');
  });
  it('tells a mobile from the rest', () => {
    expect(isSenegalMobile('777917330')).toBe(true);
    expect(isSenegalMobile('338221122')).toBe(false);
    expect(isSenegalMobile('7779173')).toBe(false);
  });
});

describe('maskMsisdn', () => {
  it('keeps two digits at each end, nothing for a short string', () => {
    expect(maskMsisdn('778561071')).toBe('77•••••71');
    expect(maskMsisdn('+221 77 856 10 71')).toBe('22•••••71');
    expect(maskMsisdn('123')).toBe('');
    expect(maskMsisdn(null)).toBe('');
  });
});
