import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import {
  isOn,
  offBehaviour,
  offMessage,
  getMaintenance,
  snapshot,
  refresh,
  onChange,
  startAutoRefresh,
  stopAutoRefresh,
  __reset,
  __hydrate,
} from './flags.js';
import { STORAGE_KEYS } from '../constants/index.js';

// The flag service is opt-in (an empty FLAGS_URL asks nothing): the suite
// runs against a build that has one.
vi.mock('../config.js', () => ({
  config: { FLAGS_URL: 'https://flags.test/api/v1/flags', APP_ID: 'mptest0000000001' },
}));

/** A blob shaped exactly like the service's /api/v1/flags/:appId response. */
const blob = (overrides = {}) => ({
  appId: 'mptest0000000001',
  slug: 'app',
  maintenance: { active: false, title: null, message: null, since: null },
  features: {
    'checkout.pay': {
      enabled: true,
      offBehaviour: 'disable',
      offMessage: 'Ce service est momentanément indisponible.',
    },
    'home.banner': { enabled: true, offBehaviour: 'hide' },
  },
  ttl: 60,
  etag: 'abc123',
  generatedAt: '2026-09-11T10:00:00.000Z',
  ...overrides,
});

/**
 * Drives wx.request's callbacks synchronously.
 * @param {{statusCode: number, data?: *}|null} response - null = network failure
 */
const stubRequest = (response) => {
  vi.spyOn(globalThis.wx, 'request').mockImplementation(({ success, fail }) => {
    if (response === null) {
      fail({ errMsg: 'request:fail' });
      return;
    }
    success(response);
  });
};

beforeEach(() => {
  globalThis.__resetWxStorage();
  __reset();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('fail-open', () => {
  it('says every feature is on when nothing has ever been fetched', () => {
    expect(isOn('checkout.pay')).toBe(true);
    expect(isOn('home.banner')).toBe(true);
    expect(getMaintenance().active).toBe(false);
  });

  it('says a feature is on when the service is unreachable', async () => {
    stubRequest(null);
    await refresh({ force: true });
    expect(isOn('checkout.pay')).toBe(true);
    expect(getMaintenance().active).toBe(false);
  });

  it('treats a non-200 as unreachable rather than as all-off', async () => {
    stubRequest({ statusCode: 503, data: 'Service Unavailable' });
    await refresh({ force: true });
    expect(isOn('checkout.pay')).toBe(true);
  });

  it('treats a 200 carrying a non-blob as unreachable', async () => {
    // A captive portal or proxy notice answers 200 with HTML. Reading that as
    // "no features exist" would be indistinguishable from a deliberate all-off.
    stubRequest({ statusCode: 200, data: '<html>login required</html>' });
    await refresh({ force: true });
    expect(isOn('checkout.pay')).toBe(true);
  });

  it('says a key the service never declared is on', async () => {
    stubRequest({ statusCode: 200, data: blob() });
    await refresh({ force: true });
    // A newer client asking about a key this registry has not shipped yet.
    expect(isOn('some.future.feature')).toBe(true);
  });

  it('keeps the last known good blob when a later fetch fails', async () => {
    stubRequest({
      statusCode: 200,
      data: blob({
        features: {
          'checkout.pay': { enabled: false, offBehaviour: 'disable' },
        },
      }),
    });
    await refresh({ force: true });
    expect(isOn('checkout.pay')).toBe(false);

    stubRequest(null);
    await refresh({ force: true });
    expect(isOn('checkout.pay')).toBe(false);
  });
});

describe('reading the blob', () => {
  it('applies an operator override', async () => {
    stubRequest({
      statusCode: 200,
      data: blob({
        features: {
          'checkout.pay': {
            enabled: false,
            offBehaviour: 'disable',
            offMessage: 'Fermé',
          },
          'home.banner': { enabled: true, offBehaviour: 'hide' },
        },
      }),
    });
    await refresh({ force: true });

    expect(isOn('checkout.pay')).toBe(false);
    expect(offBehaviour('checkout.pay')).toBe('disable');
    expect(offMessage('checkout.pay')).toBe('Fermé');
    expect(isOn('home.banner')).toBe(true);
  });

  it("reports maintenance with the operator's own copy", async () => {
    stubRequest({
      statusCode: 200,
      data: blob({
        maintenance: {
          active: true,
          title: 'Maintenance',
          message: 'Retour à 14h',
          since: null,
        },
      }),
    });
    await refresh({ force: true });

    expect(getMaintenance()).toEqual({
      active: true,
      title: 'Maintenance',
      message: 'Retour à 14h',
    });
  });

  it('defaults offBehaviour to hide for an undeclared key', () => {
    expect(offBehaviour('nothing.here')).toBe('hide');
    expect(offMessage('nothing.here')).toBe('');
  });
});

describe('snapshot for WXML', () => {
  it('emits a plain key → boolean map', async () => {
    stubRequest({
      statusCode: 200,
      data: blob({
        features: {
          'checkout.pay': { enabled: false, offBehaviour: 'disable' },
          'home.banner': { enabled: true, offBehaviour: 'hide' },
        },
      }),
    });
    await refresh({ force: true });

    expect(snapshot().flags).toEqual({
      'checkout.pay': false,
      'home.banner': true,
    });
  });

  it('is empty before any fetch — which is why WXML must compare to false', () => {
    // `!_flags['x']` on this empty map is TRUE, and would mute every banner on
    // a cold start. Templates use `=== false` / `!== false` for that reason.
    const { flags } = snapshot();
    expect(flags).toEqual({});
    expect(flags['checkout.pay']).toBeUndefined();
    expect(flags['checkout.pay'] === false).toBe(false);
    expect(flags['checkout.pay'] !== false).toBe(true);
  });
});

describe('realm selection', () => {
  it('asks for the id this build was published under', async () => {
    const { config } = await import('../config.js');
    /** @type {string|null} */
    let requested = null;
    vi.spyOn(globalThis.wx, 'request').mockImplementation(({ url, success }) => {
      requested = url;
      success({ statusCode: 200, data: blob() });
    });

    await refresh({ force: true });
    // APP_ID is the single identity: the auth broker, the txn-verify oracle,
    // the deeplink and the flag service all send this one value. It is also
    // what selects a realm, so a sandbox build cannot read production's
    // switches even if it wanted to.
    expect(requested).toBe(`${config.FLAGS_URL}/${config.APP_ID}`);
  });

  it('asks nothing when the build has no flag service', async () => {
    const { config } = await import('../config.js');
    const url = config.FLAGS_URL;
    config.FLAGS_URL = '';
    const request = vi.spyOn(globalThis.wx, 'request');
    try {
      expect(await refresh({ force: true })).toBe(false);
      expect(request).not.toHaveBeenCalled();
      expect(isOn('checkout.pay')).toBe(true);
    } finally {
      config.FLAGS_URL = url;
    }
  });
});

describe('caching', () => {
  it('survives a restart through storage', async () => {
    stubRequest({
      statusCode: 200,
      data: blob({
        features: {
          'checkout.pay': { enabled: false, offBehaviour: 'disable' },
        },
      }),
    });
    await refresh({ force: true });

    // Restart: memory is gone, storage is not.
    __reset();
    expect(isOn('checkout.pay')).toBe(true);
    __hydrate();
    expect(isOn('checkout.pay')).toBe(false);
  });

  it('writes the blob to the documented storage key', async () => {
    stubRequest({ statusCode: 200, data: blob() });
    await refresh({ force: true });
    expect(wx.getStorageSync(STORAGE_KEYS.FEATURE_FLAGS).etag).toBe('abc123');
  });

  it('replays the ETag and keeps the cache on a 304', async () => {
    stubRequest({
      statusCode: 200,
      data: blob({
        features: {
          'checkout.pay': { enabled: false, offBehaviour: 'disable' },
        },
      }),
    });
    await refresh({ force: true });

    /** @type {object|null} */
    let sentHeader = null;
    vi.spyOn(globalThis.wx, 'request').mockImplementation(({ header, success }) => {
      sentHeader = header;
      success({ statusCode: 304 });
    });
    const changed = await refresh({ force: true });

    expect(sentHeader['If-None-Match']).toBe('W/"abc123"');
    expect(changed).toBe(false);
    expect(isOn('checkout.pay')).toBe(false);
  });

  it("rate-limits unforced refreshes so foreground events can't hammer it", async () => {
    stubRequest({ statusCode: 200, data: blob() });
    await refresh({ force: true });
    expect(globalThis.wx.request).toHaveBeenCalledTimes(1);

    await refresh();
    await refresh();
    expect(globalThis.wx.request).toHaveBeenCalledTimes(1);
  });

  it('never rejects, whatever wx.request does', async () => {
    vi.spyOn(globalThis.wx, 'request').mockImplementation(() => {
      throw new Error('wx exploded');
    });
    await expect(refresh({ force: true })).resolves.toBe(false);
    expect(isOn('checkout.pay')).toBe(true);
  });

  it("prefers the service's ETag header over the body field and replays it verbatim", async () => {
    vi.spyOn(globalThis.wx, 'request').mockImplementation(({ success }) => {
      success({
        statusCode: 200,
        data: blob({ etag: 'body-etag' }),
        header: { ETag: '"srv-etag"' },
      });
    });
    await refresh({ force: true });

    /** @type {object|null} */
    let sentHeader = null;
    vi.spyOn(globalThis.wx, 'request').mockImplementation(({ header, success }) => {
      sentHeader = header;
      success({ statusCode: 304 });
    });
    await refresh({ force: true });
    expect(sentHeader['If-None-Match']).toBe('"srv-etag"');
  });

  it('passes the requested timeout to wx.request', async () => {
    /** @type {number|null} */
    let sent = null;
    vi.spyOn(globalThis.wx, 'request').mockImplementation(({ timeout, success }) => {
      sent = timeout;
      success({ statusCode: 200, data: blob() });
    });
    await refresh({ force: true, timeout: 2500 });
    expect(sent).toBe(2500);
  });
});

describe('freshness', () => {
  it('a failed fetch lifts the rate limit so the next foreground event retries at once', async () => {
    stubRequest(null);
    await refresh({ force: true });
    expect(globalThis.wx.request).toHaveBeenCalledTimes(1);

    globalThis.wx.request.mockClear();
    stubRequest({ statusCode: 200, data: blob() });
    await refresh(); // unforced, would normally be throttled for 30 s
    expect(globalThis.wx.request).toHaveBeenCalledTimes(1);
    expect(isOn('checkout.pay')).toBe(true);
  });

  it('concurrent callers share one in-flight request', async () => {
    /** @type {Function|null} */
    let release = null;
    vi.spyOn(globalThis.wx, 'request').mockImplementation(({ success }) => {
      release = () => success({ statusCode: 200, data: blob() });
    });
    const first = refresh({ force: true });
    const second = refresh({ force: true });
    const third = refresh(); // throttled callers get the live answer too
    expect(globalThis.wx.request).toHaveBeenCalledTimes(1);
    release();
    await expect(Promise.all([first, second, third])).resolves.toEqual([true, true, true]);
  });

  it('tells subscribers when a new blob lands, not on 304 or failure', async () => {
    const seen = [];
    const unsubscribe = onChange((snap) => seen.push(snap.maintenance.active));

    stubRequest({
      statusCode: 200,
      data: blob({
        maintenance: { active: true, title: 'M', message: '', since: null },
      }),
    });
    await refresh({ force: true });
    expect(seen).toEqual([true]);

    stubRequest({ statusCode: 304 });
    await refresh({ force: true });
    stubRequest(null);
    await refresh({ force: true });
    expect(seen).toEqual([true]);

    unsubscribe();
    stubRequest({ statusCode: 200, data: blob() });
    await refresh({ force: true });
    expect(seen).toEqual([true]);
  });

  it('a throwing subscriber does not break the fetch or the other subscribers', async () => {
    const seen = [];
    onChange(() => {
      throw new Error('page gone');
    });
    onChange(() => seen.push('ok'));
    stubRequest({ statusCode: 200, data: blob() });
    await expect(refresh({ force: true })).resolves.toBe(true);
    expect(seen).toEqual(['ok']);
  });
});

describe('ttl auto-refresh', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("re-fetches on the blob's own ttl while auto-refresh is on", async () => {
    stubRequest({ statusCode: 200, data: blob({ ttl: 60 }) });
    startAutoRefresh();
    await refresh({ force: true });
    expect(globalThis.wx.request).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(59000);
    expect(globalThis.wx.request).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(globalThis.wx.request).toHaveBeenCalledTimes(2);
    // Re-armed after the second fetch too.
    await vi.advanceTimersByTimeAsync(60000);
    expect(globalThis.wx.request).toHaveBeenCalledTimes(3);
  });

  it('never polls faster than the 30 s floor, whatever ttl says', async () => {
    stubRequest({ statusCode: 200, data: blob({ ttl: 1 }) });
    startAutoRefresh();
    await refresh({ force: true });
    await vi.advanceTimersByTimeAsync(29000);
    expect(globalThis.wx.request).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(globalThis.wx.request).toHaveBeenCalledTimes(2);
  });

  it('stops when the app goes to the background', async () => {
    stubRequest({ statusCode: 200, data: blob({ ttl: 60 }) });
    startAutoRefresh();
    await refresh({ force: true });
    stopAutoRefresh();
    await vi.advanceTimersByTimeAsync(600000);
    expect(globalThis.wx.request).toHaveBeenCalledTimes(1);
  });

  it('does not arm a timer when auto-refresh was never started', async () => {
    stubRequest({ statusCode: 200, data: blob({ ttl: 60 }) });
    await refresh({ force: true });
    await vi.advanceTimersByTimeAsync(600000);
    expect(globalThis.wx.request).toHaveBeenCalledTimes(1);
  });
});

describe('a host that never answers', () => {
  it('releases the caller at the ceiling: the checkout waits on this call', async () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(globalThis.wx, 'request').mockImplementation(() => {});
      let answered = null;
      refresh({ force: true, timeout: 3000 }).then((changed) => {
        answered = changed;
      });
      await vi.advanceTimersByTimeAsync(3500);
      expect(answered).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
