// ============================================================================
// Vitest setup — a minimal `wx` runtime stub so utils/ modules import cleanly
// under node. Storage is a real in-memory Map (anything that persists depends on
// read-back working); everything network/UI is an inert spy a test can
// override with vi.spyOn(global.wx, 'request')…
// ============================================================================

import { vi } from 'vitest';

/** In-memory wx.storage backing store — reset between tests. */
const storage = new Map();

const wxStub = {
  getStorageSync: (key) => (storage.has(key) ? storage.get(key) : ''),
  setStorageSync: (key, value) => {
    storage.set(key, value);
  },
  removeStorageSync: (key) => {
    storage.delete(key);
  },
  clearStorageSync: () => {
    storage.clear();
  },
  // Answers a failure by default: a test about the network stubs its own, and
  // a caller that awaits a request never hangs on one nobody meant to answer.
  request: vi.fn(({ fail } = {}) => fail && fail({ errMsg: 'request:fail stub' })),
  reportEvent: vi.fn(),
  getRealtimeLogManager: () => null,
  getSystemInfoSync: () => ({ platform: 'devtools', theme: 'light' }),
  showToast: vi.fn(),
  navigateTo: vi.fn(),
  redirectTo: vi.fn(),
  switchTab: vi.fn(),
  reLaunch: vi.fn(),
  navigateBack: vi.fn(),
  base64ToArrayBuffer: (b64) => Uint8Array.from(Buffer.from(b64, 'base64')).buffer,
  arrayBufferToBase64: (buf) => Buffer.from(buf).toString('base64'),
  invokeNativePlugin: vi.fn(),
};

globalThis.wx = wxStub;
globalThis.__resetWxStorage = () => storage.clear();
