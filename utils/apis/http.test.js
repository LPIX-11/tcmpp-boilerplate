// ============================================================================
// http — the sentence a failed call carries. Services answer problem details;
// what reaches a page must be the server's own line, whatever the shape of
// the body.
// ============================================================================

import { describe, it, expect, vi } from 'vitest';

vi.mock('../config.js', () => ({ config: { USE_MOCKS: false, BASE_URL: '' } }));
const authMock = vi.hoisted(() => ({ invalidateToken: vi.fn(() => true) }));
vi.mock('./auth.js', () => ({
  auth: () => Promise.resolve('tok'),
  invalidateToken: authMock.invalidateToken,
}));

import { messageOf } from './http.js';

describe('messageOf', () => {
  it('reads the problem-detail line', () => {
    expect(
      messageOf({
        type: '/bad-request',
        title: 'Bad Request',
        status: '400',
        detail: 'Category Probe allows at most 4 place(s) per order, and 5 were requested.',
      })
    ).toBe('Category Probe allows at most 4 place(s) per order, and 5 were requested.');
  });

  it('flattens a validation errors map instead of surfacing an object', () => {
    expect(messageOf({ errors: { quantity: 'must be at most 10', name: 'required' } })).toBe(
      'quantity: must be at most 10 · name: required'
    );
    expect(messageOf({ errors: ['a', 'b'] })).toBe('a · b');
  });

  it('prefers the detail when both are present', () => {
    expect(messageOf({ detail: 'Request validation failed', errors: { q: 'x' } })).toBe(
      'Request validation failed'
    );
  });

  it('keeps the words of a detail the server cut short', () => {
    const raw =
      '\n            {\n                "type": "https://api.orange-sonatel.com/errors/conflict",\n' +
      '                "status": "409",\n                "code": "",\n' +
      '                "detail": "This buyer already holds 1';
    expect(messageOf(raw)).toBe('This buyer already holds 1');
  });

  it('recovers the detail from a body the server could not serialise', () => {
    const raw =
      '\n {\n "type": "https://api.orange-sonatel.com/errors/conflict",\n "status": "409",\n "detail": "Event "ZZ Probe" is CANCELLED: nothing can be held."\n }\n';
    expect(messageOf(raw)).toBe('Event "ZZ Probe" is CANCELLED: nothing can be held.');
  });

  it('falls back to the message, the title, then a generic line', () => {
    expect(messageOf({ message: 'Nope' })).toBe('Nope');
    expect(messageOf({ title: 'Conflict' })).toBe('Conflict');
    expect(messageOf(null)).toBe('Request failed');
    expect(messageOf('<html>gateway</html>')).toBe('Request failed');
  });
});

describe('the acting organisation on the wire', () => {
  it('sends the default organisation, and the call’s own when given', async () => {
    const { httpClient } = await import('./http.js');
    const { HTTP_CONFIG } = await import('../constants/index.js');
    const sent = [];
    const request = vi.spyOn(globalThis.wx, 'request').mockImplementation((call) => {
      sent.push(call.header);
      call.success({ statusCode: 200, data: {}, header: {} });
    });
    httpClient.setOrganisationId(225);
    await httpClient.get('/items');
    await httpClient.post('/items?organisationId=193', {}, { organisationId: 193 });
    await httpClient.get('/items', { organisationId: null });
    expect(sent[0][HTTP_CONFIG.HEADER_ACTING_ORG]).toBe('225');
    expect(sent[1][HTTP_CONFIG.HEADER_ACTING_ORG]).toBe('193');
    expect(sent[2][HTTP_CONFIG.HEADER_ACTING_ORG]).toBe('225');
    httpClient.setOrganisationId(null);
    request.mockRestore();
  });
});

describe('a refused token (401) is renewed, once', () => {
  it('drops the refused token and replays the call on a fresh one', async () => {
    const { httpClient } = await import('./http.js');
    authMock.invalidateToken.mockClear();
    let n = 0;
    const request = vi.spyOn(globalThis.wx, 'request').mockImplementation((call) => {
      n += 1;
      call.success(
        n === 1
          ? { statusCode: 401, data: { title: 'Unauthorized' }, header: {} }
          : { statusCode: 200, data: { ok: true }, header: {} }
      );
    });
    httpClient.setToken('old');
    const res = await httpClient.post('/orders/O1/confirm', {});
    expect(res.data).toEqual({ ok: true });
    expect(n).toBe(2);
    expect(authMock.invalidateToken).toHaveBeenCalledWith('old');
    request.mockRestore();
  });

  it('surfaces a second 401 instead of looping', async () => {
    const { httpClient } = await import('./http.js');
    let n = 0;
    const request = vi.spyOn(globalThis.wx, 'request').mockImplementation((call) => {
      n += 1;
      call.success({ statusCode: 401, data: {}, header: {} });
    });
    await expect(httpClient.get('/items')).rejects.toMatchObject({ status: 401 });
    expect(n).toBe(2);
    request.mockRestore();
  });

  it('never replays any other refusal', async () => {
    const { httpClient } = await import('./http.js');
    let n = 0;
    const request = vi.spyOn(globalThis.wx, 'request').mockImplementation((call) => {
      n += 1;
      call.success({ statusCode: 409, data: {}, header: {} });
    });
    await expect(httpClient.post('/x', {})).rejects.toMatchObject({ status: 409 });
    expect(n).toBe(1);
    request.mockRestore();
  });
});
