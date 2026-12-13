// ============================================================================
// The build every test suite runs against, in place of utils/config.js.
//
// utils/config.js is gitignored (it names app ids), so a fresh clone has none
// and a developer's copy says whatever they last tried. vitest.config.js
// resolves every import of it to this file: a sandbox build, host not
// simulated, no flag service. A suite that needs another build mocks the
// config itself (`vi.mock('../config.js', …)`).
// ============================================================================

export const config = {
  DEV: true,
  SIMULATE: false,
  USE_MOCKS: false,
  APP_ID: 'mptest0000000001',
  GATEWAY_URL: '',
  MERCHANT_CODE: '',
  API_URL_OVERRIDE: '',
  FLAGS_URL: '',
  ASSETS_URL: '',
  BASE_URL: '',
};
