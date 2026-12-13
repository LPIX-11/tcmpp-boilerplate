// ============================================================================
// The rail × the build: which merchant is paid, which backend is reached,
// and when the host may be faked. Each case reloads the modules with its own
// config, so the file is a table of builds.
// ============================================================================

import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Load the rail against one build.
 * @param {{dev?: boolean, simulate?: boolean, config?: Object, baked?: number}} build
 */
const load = async ({ dev = true, simulate = false, config = {}, baked = 0 } = {}) => {
  vi.resetModules();
  vi.doMock('../config.js', () => ({ config: { DEV: dev, SIMULATE: simulate, ...config } }));
  vi.doMock('../constants/index.js', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, PAYMENT_CONFIG: { ...actual.PAYMENT_CONFIG, MERCHANT_CODE: baked } };
  });
  return import('./rail.js');
};

beforeEach(() => {
  globalThis.__resetWxStorage();
});

describe('merchantCode — broker session, then config, then the baked 0', () => {
  it('is closed (0) when no source has a code', async () => {
    const rail = await load();
    expect(rail.merchantCode()).toBe('0');
  });

  it('reads the generated config, and the broker’s code over it', async () => {
    const rail = await load({ config: { MERCHANT_CODE: '467652' } });
    expect(rail.merchantCode()).toBe('467652');
    rail.setSessionMerchantCode(998877);
    expect(rail.merchantCode()).toBe('998877');
  });

  it('keeps the broker’s code across a restart, until it is reset', async () => {
    let rail = await load();
    rail.setSessionMerchantCode('998877');
    rail = await load();
    expect(rail.merchantCode()).toBe('998877');
    rail.resetMerchantCode();
    expect(rail.merchantCode()).toBe('0');
  });
});

describe('isProductionBackend', () => {
  it('follows the build when the config names no address', async () => {
    expect((await load({ dev: true })).isProductionBackend()).toBe(false);
    expect((await load({ dev: false })).isProductionBackend()).toBe(true);
  });

  it('believes an explicit address over the build', async () => {
    const prod = 'https://api.orange-sonatel.com/api/miniapp/authBroker/v1';
    const sandbox = 'https://api.sandbox.orange-sonatel.com/api/miniapp/authBroker/v1';
    expect((await load({ dev: true, config: { GATEWAY_URL: prod } })).isProductionBackend()).toBe(
      true
    );
    expect(
      (await load({ dev: false, config: { GATEWAY_URL: sandbox } })).isProductionBackend()
    ).toBe(false);
    expect(
      (
        await load({ dev: true, config: { GATEWAY_URL: sandbox, API_URL_OVERRIDE: prod } })
      ).isProductionBackend()
    ).toBe(true);
  });
});

describe('simulationAllowed — the fake never ships, and never meets production', () => {
  it('needs a dev build AND the switch', async () => {
    expect((await load({ dev: true, simulate: true })).simulationAllowed()).toBe(true);
    expect((await load({ dev: true, simulate: false })).simulationAllowed()).toBe(false);
    expect((await load({ dev: false, simulate: true })).simulationAllowed()).toBe(false);
  });

  it('is refused against a production backend whatever the flags say', async () => {
    const rail = await load({
      dev: true,
      simulate: true,
      config: { GATEWAY_URL: 'https://api.orange-sonatel.com/api/miniapp/authBroker/v1' },
    });
    expect(rail.simulationAllowed()).toBe(false);
  });
});
