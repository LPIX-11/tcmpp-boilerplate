import { describe, it, expect, beforeEach } from 'vitest';
import {
  noteServerDate,
  serverNow,
  clockOffsetMs,
  isServerClockKnown,
  resetServerClock,
} from './clock.js';
import { STORAGE_KEYS } from '../constants/index.js';

beforeEach(() => {
  globalThis.__resetWxStorage();
  resetServerClock();
});

describe('server clock', () => {
  it('is the local clock until a server date is seen', () => {
    expect(isServerClockKnown()).toBe(false);
    expect(Math.abs(serverNow() - Date.now())).toBeLessThan(50);
  });

  it('keeps the offset between the Date header and the local clock', () => {
    const local = Date.UTC(2026, 9, 23, 19, 47, 0);
    expect(noteServerDate('Thu, 23 Oct 2026 19:47:40 GMT', local)).toBe(true);
    expect(clockOffsetMs()).toBe(40 * 1000);
    expect(isServerClockKnown()).toBe(true);
  });

  it('ignores an unreadable header', () => {
    expect(noteServerDate(undefined)).toBe(false);
    expect(noteServerDate('nope')).toBe(false);
    expect(isServerClockKnown()).toBe(false);
  });

  it('persists the offset for a cold start without network', () => {
    const local = Date.UTC(2026, 9, 23, 19, 47, 0);
    noteServerDate('Thu, 23 Oct 2026 19:46:30 GMT', local);
    // A fresh module state (new process) reads it back from storage.
    resetServerClock();
    globalThis.wx.setStorageSync(STORAGE_KEYS.CLOCK_OFFSET, -30000);
    expect(clockOffsetMs()).toBe(-30000);
    expect(isServerClockKnown()).toBe(true);
  });

  it('does not churn on sub-second jitter', () => {
    const local = Date.UTC(2026, 9, 23, 19, 47, 0, 0);
    noteServerDate('Thu, 23 Oct 2026 19:47:10 GMT', local);
    noteServerDate('Thu, 23 Oct 2026 19:47:10 GMT', local + 400);
    expect(clockOffsetMs()).toBe(10000);
  });
});

describe('a stated server instant outranks the header', () => {
  it('sets the offset to the millisecond, and a header a second off does not undo it', async () => {
    const { noteServerInstant, noteServerDate, clockOffsetMs, resetServerClock } =
      await import('./clock.js');
    resetServerClock();
    const local = Date.parse('2026-11-21T09:18:53.897Z');
    expect(noteServerInstant('2026-11-21T09:18:53.961408654Z', local)).toBe(true);
    expect(clockOffsetMs()).toBe(64);
    // the same exchange's Date header, cut to the second
    noteServerDate('Sat, 21 Nov 2026 09:18:53 GMT', local);
    expect(clockOffsetMs()).toBe(64);
    // a real jump still wins
    noteServerDate('Sat, 21 Nov 2026 09:19:10 GMT', local);
    expect(clockOffsetMs()).toBeGreaterThan(15000);
    expect(noteServerInstant('not a date', local)).toBe(false);
    expect(noteServerInstant('', local)).toBe(false);
    resetServerClock();
  });
});
