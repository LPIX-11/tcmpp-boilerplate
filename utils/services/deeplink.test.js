import { describe, it, expect, vi } from 'vitest';
import { entryValue, quantityOf, routeForEntry, maskedEntry, describeEntry } from './deeplink.js';

vi.mock('../config.js', () => ({ config: { APP_ID: 'mptest' } }));

describe('entryValue / quantityOf', () => {
  it('reads the first alias present, with a custom table too', () => {
    expect(entryValue({ reference: 'R1' }, 'id')).toBe('R1');
    expect(entryValue({ evenement: 'E1' }, 'event', { event: ['event', 'evenement'] })).toBe('E1');
    expect(entryValue({}, 'id')).toBe('');
  });

  it('accepts a count between 1 and the cap only', () => {
    expect(quantityOf('3')).toBe(3);
    expect(quantityOf('0')).toBeNull();
    expect(quantityOf('11')).toBeNull();
    expect(quantityOf('11', 20)).toBe(11);
    expect(quantityOf('abc')).toBeNull();
  });
});

describe('routeForEntry', () => {
  const routes = {
    pages: {
      home: { method: 'switchTab', url: '/pages/index/index' },
      demo: { method: 'navigateTo', url: '/pages/demo/index' },
    },
    detail: (id) => ({ method: 'navigateTo', url: `/pages/detail/index?id=${id}` }),
  };

  it('routes an id to the detail route and a page to its row', () => {
    expect(routeForEntry({ id: '42' }, routes)).toEqual({
      method: 'navigateTo',
      url: '/pages/detail/index?id=42',
    });
    expect(routeForEntry({ page: 'Demo' }, routes)).toEqual(routes.pages.demo);
  });

  it('routes nowhere on unknown keys or without a table', () => {
    expect(routeForEntry({ montant: '5000' }, routes)).toBeNull();
    expect(routeForEntry({ id: '1' })).toBeNull();
  });
});

describe('maskedEntry / describeEntry', () => {
  it('masks phone numbers and keeps the rest', () => {
    expect(maskedEntry({ msisdn: '783064988', page: 'x' })).toEqual({
      msisdn: '78•••••88',
      page: 'x',
    });
    expect(maskedEntry({ tel: '12' })).toEqual({ tel: '•••' });
  });

  it('describes the params in one line, masked', () => {
    expect(describeEntry({ msisdn: '783064988', id: '42' })).toBe('msisdn=78•••••88 · id=42');
    expect(describeEntry({ a: 'x'.repeat(200) }).length).toBeLessThanOrEqual(120);
  });
});
