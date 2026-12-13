// ============================================================================
// safe-area — the insets that keep a top bar out from under the notch.
//
// This is a class of bug the DevTools simulator hides: it reports a tidy
// status bar and no gesture inset, so everything looks right until the app
// is on a real phone. Hence tests against the shapes real devices report.
// ============================================================================

import { describe, it, expect } from 'vitest';
import { safeAreaMetrics, safeAreaStyle, topbarRightInset } from './safe-area.js';

/** iPhone 14 Pro, 393pt wide: notch + gesture bar. */
const NOTCHED = {
  statusBarHeight: 54,
  screenHeight: 852,
  safeArea: { top: 54, bottom: 818, height: 764 },
};

/** An older Android: status bar, hardware buttons, no gesture inset. */
const FLAT = {
  statusBarHeight: 24,
  screenHeight: 640,
  safeArea: { top: 24, bottom: 640, height: 616 },
};

describe('safeAreaMetrics', () => {
  it('reads both insets off a notched device', () => {
    expect(safeAreaMetrics(NOTCHED)).toEqual({ top: 54, bottom: 34 });
  });

  it('reports no bottom inset when there is no gesture bar', () => {
    expect(safeAreaMetrics(FLAT)).toEqual({ top: 24, bottom: 0 });
  });

  it('prefers statusBarHeight over safeArea.top', () => {
    // The runtime is most consistent about statusBarHeight; safeArea.top has
    // been seen to include more than the status bar on some Androids.
    const odd = { ...NOTCHED, statusBarHeight: 44, safeArea: { ...NOTCHED.safeArea, top: 90 } };
    expect(safeAreaMetrics(odd).top).toBe(44);
  });

  it('falls back to safeArea.top when statusBarHeight is absent', () => {
    expect(safeAreaMetrics({ safeArea: { top: 47, bottom: 800 }, screenHeight: 844 }).top).toBe(47);
  });

  it('returns zeros rather than NaN when the runtime says nothing', () => {
    // A NaN would reach the DOM as `--safe-top: NaNpx`, which invalidates the
    // whole calc() and collapses the bar to zero padding.
    expect(safeAreaMetrics({})).toEqual({ top: 0, bottom: 0 });
    expect(safeAreaMetrics(null)).toEqual({ top: 0, bottom: 0 });
    expect(safeAreaMetrics({ statusBarHeight: undefined })).toEqual({ top: 0, bottom: 0 });
  });

  it('rejects nonsense readings instead of trusting them', () => {
    expect(safeAreaMetrics({ statusBarHeight: -10 }).top).toBe(0);
    expect(safeAreaMetrics({ statusBarHeight: 5000 }).top).toBe(120);
    // safeArea.bottom above screenHeight would give a negative inset.
    expect(safeAreaMetrics({ screenHeight: 800, safeArea: { bottom: 900 } }).bottom).toBe(0);
  });

  it('rounds to whole pixels', () => {
    expect(safeAreaMetrics({ statusBarHeight: 47.6667 }).top).toBe(48);
  });
});

describe('safeAreaStyle', () => {
  it('emits every custom property in px', () => {
    expect(safeAreaStyle({ top: 54, bottom: 34, right: 103 })).toBe(
      '--safe-top: 54px; --safe-bottom: 34px; --topbar-right: 103px;'
    );
  });

  it('still emits zeros, so calc() stays valid', () => {
    // Omitting the declaration would leave var(--safe-top) unresolved and
    // every `calc(var(--safe-top) + 30rpx)` invalid.
    expect(safeAreaStyle({ top: 0, bottom: 0, right: 18 })).toBe(
      '--safe-top: 0px; --safe-bottom: 0px; --topbar-right: 18px;'
    );
  });
});

describe('topbarRightInset', () => {
  /** iPhone 14 Pro: the host capsule is 87px wide, 7px from the edge. */
  const PHONE = { windowWidth: 393, screenWidth: 393 };
  const CAPSULE = { left: 299, right: 386, top: 58, bottom: 90, width: 87, height: 32 };

  it('reserves the capsule plus a gap, so a chip never sits under « … » / « X »', () => {
    expect(topbarRightInset(PHONE, CAPSULE)).toBe(393 - 299 + 8);
  });

  it('falls back to the gutter when the host reports no capsule', () => {
    expect(topbarRightInset(PHONE, null)).toBe(Math.round((36 * 393) / 750));
    expect(topbarRightInset(PHONE, { left: 0 })).toBe(Math.round((36 * 393) / 750));
  });

  it('never reserves less than the gutter nor more than half the bar', () => {
    expect(topbarRightInset(PHONE, { left: 392 })).toBe(Math.round((36 * 393) / 750));
    expect(topbarRightInset(PHONE, { left: 20 })).toBe(Math.round(393 / 2));
  });
});
