// ============================================================================
// utils/helpers/pull-refresh.js — how every page answers a pull-down. The
// spinner must ALWAYS stop (done, failed, or hung), never flicker, never run
// two reloads at once, and never reload a page that refuses (payment).
// ============================================================================

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { pullRefresh, PULL_REFRESH_TIMEOUT_MS, PULL_REFRESH_MIN_MS } from './pull-refresh.js';

/** Run to the end, firing every (fake) timer. */
const settle = async (promise) => {
  let done = false;
  promise.finally(() => {
    done = true;
  });
  for (let i = 0; i < 100 && !done; i += 1) {
    await vi.advanceTimersByTimeAsync(250);
  }
  return promise;
};

beforeEach(() => {
  vi.useFakeTimers();
  wx.stopPullDownRefresh = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('pullRefresh', () => {
  it('runs the reload, then stops the spinner', async () => {
    const page = {};
    const reload = vi.fn().mockResolvedValue();

    await settle(pullRefresh(page, reload));

    expect(reload).toHaveBeenCalledTimes(1);
    expect(wx.stopPullDownRefresh).toHaveBeenCalledTimes(1);
    expect(page._pullRefreshing).toBe(false);
  });

  it('keeps the spinner up at least the minimum time — no flicker', async () => {
    const pending = pullRefresh({}, () => Promise.resolve());

    await vi.advanceTimersByTimeAsync(PULL_REFRESH_MIN_MS - 50);
    expect(wx.stopPullDownRefresh).not.toHaveBeenCalled();

    await settle(pending);
    expect(wx.stopPullDownRefresh).toHaveBeenCalledTimes(1);
  });

  it('a failing reload still stops the spinner', async () => {
    const page = {};

    await settle(pullRefresh(page, () => Promise.reject(new Error('network'))));

    expect(wx.stopPullDownRefresh).toHaveBeenCalledTimes(1);
    expect(page._pullRefreshing).toBe(false);
  });

  it('a hung reload stops the spinner after the timeout', async () => {
    const pending = pullRefresh({}, () => new Promise(() => {}));

    await vi.advanceTimersByTimeAsync(PULL_REFRESH_TIMEOUT_MS - 100);
    expect(wx.stopPullDownRefresh).not.toHaveBeenCalled();

    await settle(pending);
    expect(wx.stopPullDownRefresh).toHaveBeenCalledTimes(1);
  });

  it('a blocked page (payment) is not reloaded — the spinner just stops', async () => {
    const reload = vi.fn();

    await settle(pullRefresh({}, reload, { blocked: true }));

    expect(reload).not.toHaveBeenCalled();
    expect(wx.stopPullDownRefresh).toHaveBeenCalledTimes(1);
  });

  it('a second pull during a reload does not start another one', async () => {
    const page = {};
    const reload = vi.fn(() => new Promise((resolve) => setTimeout(resolve, 2000)));

    const first = pullRefresh(page, reload);
    await settle(pullRefresh(page, reload));
    await settle(first);

    expect(reload).toHaveBeenCalledTimes(1);
    expect(wx.stopPullDownRefresh).toHaveBeenCalledTimes(2);
  });
});
