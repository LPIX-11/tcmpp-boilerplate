import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  guardScreen,
  releaseScreen,
  isScreenGuarded,
  resetScreenGuard,
  GUARD_FLASH_MS,
} from './screen-guard.js';

vi.mock('../config.js', () => ({ config: { APP_ID: 'mptest' } }));

const page = () => ({ setData: vi.fn() });

/** The host's `block_screen` calls, as `{activate}` payloads. */
const blockCalls = () =>
  wx.invokeNativePlugin.mock.calls
    .map(([c]) => c)
    .filter((c) => c.api_name === 'block_screen')
    .map((c) => c.data.activate);

/** Wire a fake runtime of one platform and return its listener hooks. */
const runtime = (platform) => {
  const hooks = {};
  Object.assign(globalThis.wx, {
    getSystemInfoSync: () => ({ platform }),
    invokeNativePlugin: vi.fn((c) => c.success({ result: 'success', status_code: 200, data: {} })),
    setVisualEffectOnCapture: vi.fn(({ success }) => success && success({})),
    onUserCaptureScreen: vi.fn((fn) => {
      hooks.capture = fn;
    }),
    offUserCaptureScreen: vi.fn(),
    onScreenRecordingStateChanged: vi.fn((fn) => {
      hooks.recording = fn;
    }),
    offScreenRecordingStateChanged: vi.fn(),
    getScreenRecordingState: vi.fn(({ success }) => success({ state: 'off' })),
    onAppHide: vi.fn((fn) => {
      hooks.hide = fn;
    }),
    onAppShow: vi.fn((fn) => {
      hooks.show = fn;
    }),
    offAppHide: vi.fn(),
    offAppShow: vi.fn(),
  });
  return hooks;
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  resetScreenGuard();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('screen guard', () => {
  it('masks with FLAG_SECURE on Android and lifts it with the last page', () => {
    runtime('android');
    const a = page();
    const b = page();
    guardScreen(a);
    guardScreen(b);
    expect(isScreenGuarded()).toBe(true);
    expect(wx.setVisualEffectOnCapture).toHaveBeenCalledTimes(1);
    expect(wx.setVisualEffectOnCapture.mock.calls[0][0].visualEffect).toBe('hidden');
    expect(blockCalls()).toEqual([]);
    releaseScreen(a);
    expect(isScreenGuarded()).toBe(true);
    releaseScreen(b);
    expect(isScreenGuarded()).toBe(false);
    expect(wx.setVisualEffectOnCapture.mock.calls[1][0].visualEffect).toBe('none');
  });

  it('asks the host on iOS, both ways', () => {
    runtime('ios');
    const p = page();
    guardScreen(p);
    expect(blockCalls()).toEqual([true]);
    expect(wx.setVisualEffectOnCapture).not.toHaveBeenCalled();
    releaseScreen(p);
    expect(blockCalls()).toEqual([true, false]);
  });

  it('flashes the overlay on a reported screenshot, with no dialog', () => {
    const hooks = runtime('ios');
    const p = page();
    guardScreen(p);
    hooks.capture();
    expect(p.setData).toHaveBeenLastCalledWith({ screenGuard: true });
    vi.advanceTimersByTime(GUARD_FLASH_MS + 1);
    expect(p.setData).toHaveBeenLastCalledWith({ screenGuard: false });
    expect(wx.showModal).toBeUndefined();
  });

  it('keeps the overlay up for the whole recording and in the switcher', () => {
    const hooks = runtime('android');
    const p = page();
    guardScreen(p);
    hooks.recording({ state: 'start' });
    expect(p.setData).toHaveBeenLastCalledWith({ screenGuard: true });
    hooks.recording({ state: 'stop' });
    expect(p.setData).toHaveBeenLastCalledWith({ screenGuard: false });
    hooks.hide();
    expect(p.setData).toHaveBeenLastCalledWith({ screenGuard: true });
    hooks.show();
    expect(p.setData).toHaveBeenLastCalledWith({ screenGuard: false });
  });

  it('a page that joins mid-recording gets the overlay at once', () => {
    const hooks = runtime('android');
    const a = page();
    guardScreen(a);
    hooks.recording({ state: 'start' });
    const b = page();
    guardScreen(b);
    expect(b.setData).toHaveBeenCalledWith({ screenGuard: true });
    releaseScreen(b);
    expect(b.setData).toHaveBeenLastCalledWith({ screenGuard: false });
  });

  it('is inert on a runtime without the capture APIs', () => {
    Object.assign(globalThis.wx, { getSystemInfoSync: () => ({ platform: 'devtools' }) });
    delete globalThis.wx.setVisualEffectOnCapture;
    delete globalThis.wx.onUserCaptureScreen;
    const p = page();
    expect(() => guardScreen(p)).not.toThrow();
    expect(() => releaseScreen(p)).not.toThrow();
  });
});
