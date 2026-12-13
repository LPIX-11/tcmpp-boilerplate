// ============================================================================
// withFixture — the mocks-are-strictly-OPT-IN rule:
// fixtures serve ONLY under USE_MOCKS; a live failure surfaces as a real
// error, never as plausible fixture data.
// ============================================================================

import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockConfig = vi.hoisted(() => ({ USE_MOCKS: false }));
vi.mock('../config.js', () => ({ config: mockConfig }));

import { withFixture } from './fallback.js';

describe('withFixture', () => {
  beforeEach(() => {
    mockConfig.USE_MOCKS = false;
  });

  it('unwraps res.data from a successful live call — fixture untouched', async () => {
    const fixture = vi.fn();
    const out = await withFixture(
      () => Promise.resolve({ success: true, data: [1, 2, 3], error: null, status: 200 }),
      fixture
    );
    expect(out).toEqual([1, 2, 3]);
    expect(fixture).not.toHaveBeenCalled();
  });

  it('surfaces a live failure as a REAL error — no silent fixture fallback', async () => {
    const fixture = vi.fn();
    await expect(
      withFixture(
        () => Promise.reject({ success: false, status: 500, error: { message: 'Boom interne' } }),
        fixture
      )
    ).rejects.toThrow('Boom interne');
    expect(fixture).not.toHaveBeenCalled();
  });

  it('serves the fixture ONLY when USE_MOCKS is true — the real call never fires', async () => {
    mockConfig.USE_MOCKS = true;
    const real = vi.fn();
    const out = await withFixture(real, () => ({ fixture: true }));
    expect(out).toEqual({ fixture: true });
    expect(real).not.toHaveBeenCalled();
  });

  it('synthesizes a readable message when the rejection carries none', async () => {
    await expect(withFixture(() => Promise.reject({ status: 404 }), vi.fn())).rejects.toThrow(
      'API error (404)'
    );
  });
});
