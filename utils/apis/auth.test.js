// ============================================================================
// auth — the token is kept, renewed before it expires, one flight at a time,
// and dropped when the gateway refuses it. The handshake itself is the SDK's
// (apis/native.js#openSession), stubbed here.
// ============================================================================

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const session = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock('./native.js', () => ({ openSession: session.open }));

import { auth, invalidateToken, resetAuth } from './auth.js';
import { httpClient } from './http.js';
import { merchantCode, resetMerchantCode } from '../payment/rail.js';
import { AUTH_CONFIG, STORAGE_KEYS } from '../constants/index.js';

const answer = (over = {}) => ({
  accessToken: 'tok-1',
  baseUrl: 'https://api.test/v1',
  expiresIn: 3600,
  ...over,
});

beforeEach(() => {
  globalThis.__resetWxStorage();
  resetAuth();
  resetMerchantCode();
  session.open.mockReset();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('auth', () => {
  it('opens ONE session for concurrent callers and keeps the token', async () => {
    session.open.mockResolvedValue(answer());
    const setBase = vi.spyOn(httpClient, 'setBaseUrl');
    const [a, b] = await Promise.all([auth(), auth()]);
    expect(a).toBe('tok-1');
    expect(b).toBe('tok-1');
    expect(await auth()).toBe('tok-1');
    expect(session.open).toHaveBeenCalledTimes(1);
    expect(setBase).toHaveBeenCalledWith('https://api.test/v1');
    expect(wx.getStorageSync(STORAGE_KEYS.TK_ACCESS)).toBe('tok-1');
    setBase.mockRestore();
  });

  it('renews at the cap even when the broker grants longer', async () => {
    session.open
      .mockResolvedValueOnce(answer())
      .mockResolvedValueOnce(answer({ accessToken: 'tok-2' }));
    await auth();
    vi.advanceTimersByTime(AUTH_CONFIG.RENEWAL_INTERVAL_MS - 1000);
    expect(await auth()).toBe('tok-1');
    vi.advanceTimersByTime(2000);
    expect(await auth()).toBe('tok-2');
  });

  it('renews before a short-lived token expires', async () => {
    session.open
      .mockResolvedValueOnce(answer({ expiresIn: 60 }))
      .mockResolvedValueOnce(answer({ accessToken: 'tok-2' }));
    await auth();
    vi.advanceTimersByTime(60 * 1000 - AUTH_CONFIG.EXPIRY_BUFFER_MS + 1);
    expect(await auth()).toBe('tok-2');
  });

  it('surfaces a refused session and tries again on the next call', async () => {
    session.open.mockRejectedValueOnce(Object.assign(new Error('no'), { code: 'REFUSED' }));
    await expect(auth()).rejects.toMatchObject({ code: 'REFUSED' });
    session.open.mockResolvedValueOnce(answer());
    expect(await auth()).toBe('tok-1');
  });

  it('believes a broker that names the merchant, and keeps the last one otherwise', async () => {
    session.open.mockResolvedValueOnce(answer({ merchantCode: '467652' }));
    await auth();
    expect(merchantCode()).toBe('467652');
    resetAuth();
    session.open.mockResolvedValueOnce(answer());
    await auth();
    expect(merchantCode()).toBe('467652');
  });
});

describe('invalidateToken — a 401 drops the token that was refused', () => {
  it('forgets the refused token so the next call opens a session', async () => {
    session.open
      .mockResolvedValueOnce(answer())
      .mockResolvedValueOnce(answer({ accessToken: 'tok-2' }));
    await auth();
    expect(invalidateToken('tok-1')).toBe(true);
    expect(await auth()).toBe('tok-2');
  });

  it('keeps a newer token another call minted meanwhile', async () => {
    session.open.mockResolvedValue(answer({ accessToken: 'tok-2' }));
    await auth();
    expect(invalidateToken('tok-1')).toBe(false);
    expect(await auth()).toBe('tok-2');
    expect(invalidateToken(null)).toBe(true);
  });
});
