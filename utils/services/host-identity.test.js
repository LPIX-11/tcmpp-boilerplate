import { describe, it, expect } from 'vitest';
import {
  hostMissOf,
  isHostRefusal,
  retryDelayMs,
  shouldReport,
  hostInfoOf,
  RETRY_BASE_MS,
  RETRY_MAX_MS,
} from './host-identity.js';

describe('hostMissOf — why an attempt gave no user', () => {
  it('reads a timeout when nothing was thrown', () => {
    expect(hostMissOf(null)).toEqual({ code: 'TIMEOUT', hostMessage: '' });
  });

  it('keeps the SDK’s code and the host’s own words', () => {
    expect(hostMissOf({ code: 'UNAVAILABLE', hostMessage: 'Unregistered event' })).toEqual({
      code: 'UNAVAILABLE',
      hostMessage: 'Unregistered event',
    });
    expect(hostMissOf({ raw: { errMsg: 'invokeNativePlugin:fail not support' } })).toEqual({
      code: 'HOST_ERROR',
      hostMessage: 'invokeNativePlugin:fail not support',
    });
    expect(hostMissOf({ message: 'x'.repeat(500) }).hostMessage).toHaveLength(200);
  });
});

describe('isHostRefusal — the host answered and said no', () => {
  it('tells a refusal from a silence', () => {
    expect(isHostRefusal({ code: 'UNAVAILABLE', hostMessage: 'Unregistered event' })).toBe(true);
    expect(isHostRefusal({ code: 'TIMEOUT', hostMessage: '' })).toBe(false);
    expect(isHostRefusal({ code: 'HOST_ERROR', hostMessage: 'request timed out' })).toBe(false);
    expect(isHostRefusal({ code: 'EMPTY', hostMessage: '' })).toBe(false);
    expect(isHostRefusal(null)).toBe(false);
  });
});

describe('retryDelayMs — doubling from the base to the cap', () => {
  it('backs off and stops at the cap', () => {
    expect(retryDelayMs(1)).toBe(RETRY_BASE_MS);
    expect(retryDelayMs(2)).toBe(RETRY_BASE_MS * 2);
    expect(retryDelayMs(3)).toBe(RETRY_BASE_MS * 4);
    expect(retryDelayMs(10)).toBe(RETRY_MAX_MS);
    expect(retryDelayMs(1000)).toBe(RETRY_MAX_MS);
  });
});

describe('shouldReport — the first misses, then sparsely', () => {
  it('ships the first attempts and every hundredth', () => {
    expect([1, 2, 3, 5, 10, 11, 50, 100, 101, 300].filter(shouldReport)).toEqual([
      1, 2, 5, 10, 50, 100, 300,
    ]);
  });
});

describe('hostInfoOf — what identifies the host on a device', () => {
  it('reads the fields a device report needs, empty when unknown', () => {
    expect(
      hostInfoOf({ platform: 'ios', system: 'iOS 17.4', version: '4.2.1', SDKVersion: '2.1.0' })
    ).toEqual({
      platform: 'ios',
      system: 'iOS 17.4',
      brand: '',
      model: '',
      hostVersion: '4.2.1',
      sdkVersion: '2.1.0',
    });
    expect(hostInfoOf(null).platform).toBe('');
  });
});
