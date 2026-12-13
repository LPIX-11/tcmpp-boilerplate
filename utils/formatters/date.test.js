// ============================================================================
// date — French, hand-rolled, and parsed component-by-component.
//
// The API serves naive local ISO with no offset. An engine that reads that as
// UTC shifts a 19:00 kickoff to 19:00Z, and the customer arrives an hour late.
// These tests pin the parse.
// ============================================================================

import { describe, it, expect } from 'vitest';
import {
  daysFromNow,
  formatCardDate,
  formatDayMonth,
  formatLongDate,
  formatTime,
  parseApiDate,
} from './date.js';

describe('parseApiDate', () => {
  it('reads naive ISO as LOCAL time, not UTC', () => {
    const d = parseApiDate('2026-09-05T19:00:00');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(8); // September
    expect(d.getDate()).toBe(5);
    expect(d.getHours()).toBe(19);
    expect(d.getMinutes()).toBe(0);
  });

  it('accepts a date without a time', () => {
    const d = parseApiDate('2026-09-05');
    expect(d.getDate()).toBe(5);
    expect(d.getHours()).toBe(0);
  });

  it('accepts a Date and passes it through', () => {
    const src = new Date(2026, 8, 5, 19);
    expect(parseApiDate(src)).toBe(src);
  });

  it('returns null on junk rather than an Invalid Date', () => {
    expect(parseApiDate('')).toBeNull();
    expect(parseApiDate(null)).toBeNull();
    expect(parseApiDate('bientôt')).toBeNull();
    expect(parseApiDate(new Date('nope'))).toBeNull();
  });
});

describe('French formatting', () => {
  const KICKOFF = '2026-09-05T19:00:00'; // a Saturday

  it('formats the feed card line', () => {
    expect(formatCardDate(KICKOFF)).toBe('Sam. 5 sept. · 19:00');
  });

  it('formats the event page line, capitalised', () => {
    expect(formatLongDate(KICKOFF)).toBe('Samedi 5 septembre 2026');
  });

  it('formats a bare time, zero-padded', () => {
    expect(formatTime('2026-09-05T09:05:00')).toBe('09:05');
  });

  it('formats a compact day + month', () => {
    expect(formatDayMonth(KICKOFF)).toBe('5 sept.');
  });

  it('keeps the months French never abbreviates', () => {
    expect(formatDayMonth('2026-06-10T10:00:00')).toBe('10 juin');
    expect(formatDayMonth('2026-08-10T10:00:00')).toBe('10 août');
    expect(formatDayMonth('2026-03-10T10:00:00')).toBe('10 mars');
  });

  it('returns an empty string, never « Invalid Date », on junk', () => {
    expect(formatCardDate('nope')).toBe('');
    expect(formatLongDate(null)).toBe('');
    expect(formatTime(undefined)).toBe('');
  });
});

describe('daysFromNow', () => {
  const now = new Date(2026, 8, 1, 23, 30); // 1 Sept, late evening

  it('measures whole days from midnight, not from the clock', () => {
    // 23:30 → 00:30 the next day is 30 minutes but ONE day.
    expect(daysFromNow('2026-09-02T00:30:00', now)).toBe(1);
    expect(daysFromNow('2026-09-01T08:00:00', now)).toBe(0);
    expect(daysFromNow('2026-09-05T19:00:00', now)).toBe(4);
  });

  it('is negative for the past', () => {
    expect(daysFromNow('2026-08-30T10:00:00', now)).toBe(-2);
  });

  it('is null on junk', () => {
    expect(daysFromNow('nope', now)).toBeNull();
  });
});
