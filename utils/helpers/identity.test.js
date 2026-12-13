import { describe, it, expect } from 'vitest';
import { customerNameOf, CUSTOMER_NAME_MAX } from './identity.js';

describe('customerNameOf — a backend takes 1 to N characters', () => {
  it('keeps an ordinary name as is', () => {
    expect(customerNameOf("Aïssatou N'Diaye-Sèye")).toBe("Aïssatou N'Diaye-Sèye");
  });

  it('never sends an empty name', () => {
    expect(customerNameOf('')).toBe('Client');
    expect(customerNameOf('   ')).toBe('Client');
    expect(customerNameOf(null)).toBe('Client');
    expect(customerNameOf(undefined)).toBe('Client');
  });

  it('cuts a long name at a word, within the cap', () => {
    const long = 'Mame Diarra Bousso Mbacké Fall Ndiaye Diop Sarr Gueye Faye Thiam';
    const out = customerNameOf(long);
    expect(out.length).toBeLessThanOrEqual(CUSTOMER_NAME_MAX);
    expect(long.startsWith(out)).toBe(true);
    expect(out.endsWith(' ')).toBe(false);
    expect(customerNameOf('A'.repeat(120))).toBe('A'.repeat(CUSTOMER_NAME_MAX));
  });

  it('takes another cap when the backend has one', () => {
    expect(customerNameOf('Abdoulaye Ndiaye Fall', 10)).toBe('Abdoulaye');
  });
});
