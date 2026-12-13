import { describe, it, expect } from 'vitest';
import {
  rollingPayload,
  parseScan,
  verifyScan,
  macOf,
  macLengthFor,
  dayKeyOf,
  windowOf,
  msToNextWindow,
  activationStateOf,
  activationWindowOf,
  secretOf,
  maskCode,
  freshWindowsAt,
  FRESHNESS,
  ROLLING_CONFIG,
} from './rolling-code.js';

const CODE = 'EV-S5QMNNQLIIANPFDUZMR8KEOJOO8SIHAR';
const SECRET = 'test-secret';
const SCOPE = 225;
// The day: 2026-11-14 19:00 local; the scanner runs at 18:40 that day.
const START = '2026-11-14T19:00:00';
const NOW = new Date(2026, 10, 14, 18, 40, 7).getTime();
const ctx = { secret: SECRET, scope: SCOPE, nowMs: NOW };

describe('rollingPayload', () => {
  it('keeps a 35-character code inside the 42-character QR cap', () => {
    const payload = rollingPayload({ code: CODE, startDate: START, ...ctx });
    expect(payload.length).toBe(42);
    expect(payload.startsWith(`${CODE}.`)).toBe(true);
    expect(macLengthFor(CODE)).toBe(6);
  });

  it('changes with the window and stays put inside it', () => {
    const a = rollingPayload({ code: CODE, startDate: START, ...ctx });
    const b = rollingPayload({ code: CODE, startDate: START, ...ctx, nowMs: NOW + 3000 });
    const c = rollingPayload({ code: CODE, startDate: START, ...ctx, nowMs: NOW + 15000 });
    expect(b).toBe(a);
    expect(c).not.toBe(a);
  });

  it('is empty without a date — no code the scanner would refuse', () => {
    expect(rollingPayload({ code: CODE, startDate: null, ...ctx })).toBe('');
  });

  it('never clips the MAC under four characters for a long code', () => {
    expect(macLengthFor('X'.repeat(40))).toBe(4);
    expect(macLengthFor('EV-1')).toBe(8);
  });
});

describe('parseScan', () => {
  it('splits code and MAC, upper-cased', () => {
    expect(parseScan(`${CODE}.a1b2c3`)).toEqual({ code: CODE, mac: 'A1B2C3' });
  });

  it('treats a bare code as static', () => {
    expect(parseScan(CODE)).toEqual({ code: CODE, mac: '' });
    expect(parseScan('  EV-1 ')).toEqual({ code: 'EV-1', mac: '' });
  });

  it('does not mistake a non-hex suffix for a MAC', () => {
    expect(parseScan('EV-1.hello')).toEqual({ code: 'EV-1.hello', mac: '' });
  });
});

describe('verifyScan', () => {
  const fresh = () => parseScan(rollingPayload({ code: CODE, startDate: START, ...ctx }));

  it('accepts the current window only, with a short grace at the boundary', () => {
    const W = ROLLING_CONFIG.WINDOW_MS;
    const start = Math.floor(NOW / W) * W;
    const code = (at) =>
      parseScan(rollingPayload({ code: CODE, startDate: START, ...ctx, nowMs: at }));
    expect(verifyScan(code(start + 1000), { ...ctx, nowMs: start + 14000 })).toBe(FRESHNESS.FRESH);
    expect(verifyScan(code(start + 1000), { ...ctx, nowMs: start + W + 1000 })).toBe(
      FRESHNESS.FRESH
    );
    expect(verifyScan(code(start + W + 500), { ...ctx, nowMs: start + W - 1000 })).toBe(
      FRESHNESS.FRESH
    );
    expect(freshWindowsAt(start + 7000)).toHaveLength(1);
  });

  it('kills a screenshot at the refresh', () => {
    const W = ROLLING_CONFIG.WINDOW_MS;
    const start = Math.floor(NOW / W) * W;
    const shot = parseScan(
      rollingPayload({ code: CODE, startDate: START, ...ctx, nowMs: start + 2000 })
    );
    expect(verifyScan(shot, { ...ctx, nowMs: start + W + 4000 })).toBe(FRESHNESS.STALE);
    expect(verifyScan(shot, { ...ctx, nowMs: start + 2 * W })).toBe(FRESHNESS.STALE);
    const anHour = NOW + 60 * 60 * 1000;
    expect(verifyScan(shot, { ...ctx, nowMs: anHour })).toBe(FRESHNESS.STALE);
    expect(verifyScan(shot, { ...ctx, nowMs: start + 3 * 60 * 60 * 1000 })).toBe(FRESHNESS.BAD);
  });

  it('refuses a MAC from another secret, scope or day as BAD', () => {
    expect(verifyScan(fresh(), { ...ctx, secret: 'other' })).toBe(FRESHNESS.BAD);
    expect(verifyScan(fresh(), { ...ctx, scope: 193 })).toBe(FRESHNESS.BAD);
    const eve = new Date(2026, 10, 13, 18, 40, 7).getTime();
    expect(verifyScan(fresh(), { ...ctx, nowMs: eve })).toBe(FRESHNESS.BAD);
  });

  it('still reads a pass after midnight on a night that started yesterday', () => {
    const concert = '2026-11-14T22:00:00';
    const pastMidnight = new Date(2026, 10, 15, 0, 20, 0).getTime();
    const scan = parseScan(
      rollingPayload({ code: CODE, startDate: concert, ...ctx, nowMs: pastMidnight })
    );
    expect(verifyScan(scan, { ...ctx, nowMs: pastMidnight })).toBe(FRESHNESS.FRESH);
  });

  it('reports a bare code as STATIC', () => {
    expect(verifyScan(parseScan(CODE), ctx)).toBe(FRESHNESS.STATIC);
  });

  it('is deterministic for a given window and day', () => {
    const w = windowOf(NOW);
    const day = dayKeyOf(new Date(START));
    const a = macOf({ code: CODE, window: w, secret: SECRET, scope: SCOPE, day });
    const b = macOf({ code: CODE, window: w, secret: SECRET, scope: SCOPE, day });
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9A-F]{6}$/);
  });

  it('takes a custom configuration', () => {
    const cfg = { ...ROLLING_CONFIG, WINDOW_MS: 60000 };
    const a = rollingPayload({ code: CODE, startDate: START, ...ctx, cfg });
    const b = rollingPayload({ code: CODE, startDate: START, ...ctx, nowMs: NOW + 20000, cfg });
    expect(windowOf(NOW, cfg)).toBe(Math.floor(NOW / 60000));
    expect(verifyScan(parseScan(a), { ...ctx, nowMs: NOW + 20000, cfg })).toBe(
      a === b ? FRESHNESS.FRESH : FRESHNESS.STALE
    );
  });
});

describe('windows and activation', () => {
  it('counts down to the next window boundary', () => {
    expect(msToNextWindow(0)).toBe(ROLLING_CONFIG.WINDOW_MS);
    expect(msToNextWindow(14000)).toBe(1000);
  });

  it('activates at midnight on the day and holds past the end', () => {
    const w = activationWindowOf(START, '2026-11-14T21:00:00');
    expect(new Date(w.from).getHours()).toBe(0);
    expect(w.to).toBe(new Date(2026, 10, 14, 21).getTime() + ROLLING_CONFIG.ACTIVATION_GRACE_MS);
    expect(activationStateOf(START, null, new Date(2026, 10, 13, 23, 59).getTime())).toBe('before');
    expect(activationStateOf(START, null, new Date(2026, 10, 14, 0, 0).getTime())).toBe('active');
    expect(activationStateOf(START, null, new Date(2026, 10, 15, 3, 0).getTime())).toBe('after');
    expect(activationStateOf(null, null, NOW)).toBe('unknown');
  });
});

describe('secretOf and maskCode', () => {
  it('prefers a server-set key, else the bundled one', () => {
    expect(secretOf({ qrKey: ' k9 ' })).toBe('k9');
    expect(secretOf(null)).toBe(ROLLING_CONFIG.ROLLING_KEY);
    expect(secretOf({ qrKey: '' })).toBe(ROLLING_CONFIG.ROLLING_KEY);
  });

  it('masks the middle of a code', () => {
    expect(maskCode(CODE)).toBe('EV-••••IHAR');
    expect(maskCode('EV-1')).toBe('EV-1');
    expect(maskCode('')).toBe('');
  });
});
