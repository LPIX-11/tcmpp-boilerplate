// ============================================================================
// The host boundary: what the app hands the SDK, and what it gets back.
// The SDK itself is the real, vendored build; only `wx` is stubbed.
// ============================================================================

import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Load the boundary against one build.
 * @param {Object} [config] - merged over a sandbox build with an app id
 */
const load = async (config = {}) => {
  vi.resetModules();
  vi.doMock('../config.js', () => ({
    config: { DEV: true, SIMULATE: false, APP_ID: 'mptest0000000001', ...config },
  }));
  const native = await import('./native.js');
  const { miniSDK } = await import('../../sdk/index.js');
  return { native, miniSDK };
};

beforeEach(() => {
  globalThis.__resetWxStorage();
  globalThis.wx.invokeNativePlugin = vi.fn();
});

describe('configureHost — the build’s two switches reach the SDK', () => {
  it('DEV + SIMULATE: fixtures answer, the sandbox is used', async () => {
    const { native, miniSDK } = await load({ DEV: true, SIMULATE: true });
    native.configureHost();
    expect(miniSDK.dev()).toBe(true);
    expect(miniSDK.simulated()).toBe(true);
    expect(await native.getUserInfos()).toEqual({ msisdn: '770000001', fullName: 'Dev User' });
    expect(wx.invokeNativePlugin).not.toHaveBeenCalled();
  });

  it('DEV alone: the real host, never a placeholder user', async () => {
    const { native, miniSDK } = await load({ DEV: true, SIMULATE: false });
    native.configureHost();
    expect(miniSDK.dev()).toBe(true);
    expect(miniSDK.simulated()).toBe(false);
    wx.invokeNativePlugin = vi.fn(({ fail }) =>
      fail({ errMsg: 'invokeNativePlugin:fail Unregistered event' })
    );
    const user = await native.getUserInfos();
    expect(user.msisdn).toBeNull();
    expect(user.fullName).toBeNull();
    expect(user.miss.hostMessage).toMatch(/Unregistered event/);
  });

  it('neither: a production build, whatever SIMULATE says', async () => {
    const { native, miniSDK } = await load({ DEV: false, SIMULATE: true });
    native.configureHost();
    expect(miniSDK.dev()).toBe(false);
    expect(miniSDK.simulated()).toBe(false);
  });

  it('refuses to simulate against a production backend', async () => {
    const { native, miniSDK } = await load({
      DEV: true,
      SIMULATE: true,
      GATEWAY_URL: 'https://api.orange-sonatel.com/api/miniapp/authBroker/v1',
    });
    native.configureHost();
    expect(miniSDK.simulated()).toBe(false);
  });
});

describe('the host user', () => {
  it('is the host’s, normalised by the SDK', async () => {
    const { native } = await load();
    native.configureHost();
    wx.invokeNativePlugin = vi.fn(({ success }) =>
      success({
        result: 'success',
        status_code: 200,
        data: { user: { msisdn: '+221 77 123 45 67', firstName: 'Fatou', lastName: 'Sarr' } },
      })
    );
    expect(await native.getUserInfos()).toEqual({ msisdn: '771234567', fullName: 'Fatou Sarr' });
  });
});

describe('the session — one call, wherever the build runs', () => {
  it('asks the SANDBOX broker for the code and the session in a dev build', async () => {
    const { native } = await load({ DEV: true, SIMULATE: true });
    native.configureHost();
    const urls = [];
    wx.request = vi.fn(({ url, data, success }) => {
      urls.push(url);
      success({
        statusCode: 200,
        data: url.endsWith('/auth/code')
          ? { success: true, data: { code: `C-${data.msisdn}` } }
          : {
              success: true,
              data: {
                accessToken: `T-${data.code}`,
                baseUrl: 'https://api.test/v1',
                expiresIn: 600,
              },
            },
      });
    });
    expect(await native.openSession()).toEqual({
      accessToken: 'T-C-770000001',
      baseUrl: 'https://api.test/v1',
      expiresIn: 600,
    });
    expect(urls).toEqual([
      'https://api.sandbox.orange-sonatel.com/api/miniapp/authBroker/v1/auth/code',
      'https://api.sandbox.orange-sonatel.com/api/miniapp/authBroker/v1/auth/session',
    ]);
  });

  it('rejects INVALID without an app id', async () => {
    const { native } = await load({ APP_ID: '' });
    native.configureHost();
    await expect(native.openSession()).rejects.toMatchObject({ code: native.ERROR_CODES.INVALID });
  });
});

describe('never-throwing reads', () => {
  it('answers no contacts when the host refuses', async () => {
    const { native } = await load();
    native.configureHost();
    wx.invokeNativePlugin = vi.fn(({ fail }) => fail({ errMsg: 'auth deny' }));
    expect(await native.getContacts()).toEqual([]);
  });

  it('answers the fixture book when simulated', async () => {
    const { native } = await load({ SIMULATE: true });
    native.configureHost();
    const book = await native.getContacts();
    expect(book.length).toBeGreaterThan(0);
    expect(book[0]).toHaveProperty('msisdn');
  });
});

describe('payment and transfer', () => {
  it('pays through the SDK and hands the txnid back (simulated)', async () => {
    const { native } = await load({ SIMULATE: true });
    native.configureHost();
    const result = await native.pay({
      amount: 500,
      receiver: '467652',
      receiverName: 'Ma Boutique',
      description: 'Pass journée',
      orderId: 'ORD-1',
    });
    expect(result.txnid).toMatch(/^MP-DEV-/);
    expect(result.sent).toMatchObject({ amount: 500, idService: 'ORD-1', serviceId: 'ORD-1' });
  });

  it('refuses an invalid order before anything leaves', async () => {
    const { native } = await load({ SIMULATE: true });
    native.configureHost();
    await expect(native.pay({ amount: 0, receiver: '467652' })).rejects.toMatchObject({
      code: native.ERROR_CODES.INVALID,
    });
  });

  it('transfers through the SDK (simulated)', async () => {
    const { native } = await load({ SIMULATE: true });
    native.configureHost();
    const result = await native.transfer({ amount: 1000, receiver: '771234567' });
    expect(result.txnid).toBeTruthy();
  });
});
