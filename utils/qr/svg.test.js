import { describe, it, expect } from 'vitest';
import { qrSvg, qrSvgDataUri } from './svg.js';
import { qrRenderModel } from './render.js';

const PAYLOAD = 'EV-S5QMNNQLIIANPFDUZMR8KEOJOO8SIHAR.A1B2C3';

describe('qrSvg', () => {
  it('draws one rect per dark module plus three three-layer eyes', () => {
    const model = qrRenderModel(PAYLOAD);
    const svg = qrSvg(PAYLOAD);
    const rects = (svg.match(/<rect /g) || []).length;
    // background + dots + 3 eyes × 3 layers
    expect(rects).toBe(1 + model.dots.length + 9);
    expect(svg).toContain(`viewBox="0 0 ${model.size} ${model.size}"`);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
  });

  it('is empty for an empty or oversized payload — the page falls back to text', () => {
    expect(qrSvg('')).toBe('');
    expect(qrSvg('X'.repeat(107))).toBe('');
  });

  it('is pure ASCII so the base64 is the runtime encoder’s', () => {
    const svg = qrSvg(PAYLOAD);
    // eslint-disable-next-line no-control-regex
    expect(/^[\x00-\x7f]*$/.test(svg)).toBe(true);
  });
});

describe('qrSvgDataUri', () => {
  it('wraps the SVG as a base64 data URI (the device needs base64, never percent-encoding)', () => {
    const uri = qrSvgDataUri(PAYLOAD);
    expect(uri.startsWith('data:image/svg+xml;base64,')).toBe(true);
    const decoded = Buffer.from(
      uri.slice('data:image/svg+xml;base64,'.length),
      'base64'
    ).toString();
    expect(decoded).toBe(qrSvg(PAYLOAD));
  });

  it('stays under a few dozen KB for a full event payload', () => {
    expect(qrSvgDataUri(PAYLOAD).length).toBeLessThan(40 * 1024);
  });

  it('takes an ink colour and a module grammar, and keeps three full-module eyes in every grammar', () => {
    const base = qrSvg('EV-2026-TEST');
    expect(base).toContain('fill="#171A21"');
    const red = qrSvg('EV-2026-TEST', { ink: '#a61f1f' });
    expect(red).toContain('fill="#a61f1f"');
    expect(red).not.toContain('#171A21');
    expect(qrSvg('EV-2026-TEST', { ink: 'red' })).toContain('fill="#171A21"');
    ['round', 'square', 'dot', 'vbar', 'hbar', 'leaf'].forEach((shape) => {
      const svg = qrSvg('EV-2026-TEST', {
        shape,
        eye: shape === 'dot' ? 'circle' : shape === 'square' ? 'square' : 'soft',
      });
      expect(svg.startsWith('<svg')).toBe(true);
      // the three finders: three white inner layers whatever the grammar
      expect((svg.match(/fill="#fff"/g) || []).length).toBe(4);
    });
    const dots = (qrSvg('EV-2026-TEST', { shape: 'dot' }).match(/<circle/g) || []).length;
    expect(dots).toBeGreaterThan(50);
    const squares = (qrSvg('EV-2026-TEST', { shape: 'square' }).match(/<rect/g) || []).length;
    const vbars = (qrSvg('EV-2026-TEST', { shape: 'vbar' }).match(/<rect/g) || []).length;
    expect(vbars).toBeLessThan(squares);
  });
});

describe('the server’s QR contents (76 characters)', () => {
  it('encode on a larger grid and draw in square modules whatever the grammar', async () => {
    const { qrMatrix } = await import('./index.js');
    const { qrSvg, DENSE_FROM } = await import('./svg.js');
    const dynamic = 'QD.CTMAWDGINZYV37MQB5YSUBAMXIKEDLNUSP4DNYUFWGVO5JWZAEETPWRR.QGZO5A2SFN57QHKR';
    expect(dynamic.length).toBeGreaterThan(DENSE_FROM);
    expect(qrMatrix(dynamic).version).toBe(5);
    expect(qrMatrix(dynamic).size).toBe(37);
    const square = qrSvg(dynamic, { shape: 'square' });
    expect(qrSvg(dynamic, { shape: 'dot' })).toBe(square);
    expect(qrSvg(dynamic, { shape: 'vbar' })).toBe(square);
    // a short code keeps the tribune's shape
    expect(qrSvg('EV-SHORT', { shape: 'dot' })).not.toBe(qrSvg('EV-SHORT', { shape: 'square' }));
  });

  it('every capacity edge finds its version, and one past the last is refused', async () => {
    const { qrMatrix } = await import('./index.js');
    [
      [14, 1],
      [15, 2],
      [42, 3],
      [43, 4],
      [62, 4],
      [63, 5],
      [84, 5],
      [85, 6],
      [106, 6],
    ].forEach(([length, version]) => expect(qrMatrix('A'.repeat(length)).version).toBe(version));
    expect(() => qrMatrix('A'.repeat(107))).toThrow(/too long/);
  });
});
