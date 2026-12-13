// ============================================================================
// EXAMPLE API MODULE — the shape every backend module takes.
//
// One module per backend resource (`events.js`, `tickets.js`, …), each a
// plain object of async functions. The rules the pattern enforces:
//
//   1. Authentication is NOT the module's job: httpClient awaits auth()
//      before every request (broker token, renewed near expiry).
//   2. Every call goes through withFixture(realFn, fixtureFn). Mocks are
//      STRICTLY OPT-IN (config.USE_MOCKS); with mocks off a failure is a real
//      error carrying `status`, never plausible fixture data.
//   3. The wire shape never reaches a page: a sculpt schema (utils/mappers)
//      or a mapper function turns it into the app's model here.
//   4. Errors are thrown; the page (or the loading behavior) owns the UI.
//
// Replace `items` with your resource and delete this comment block.
// ============================================================================

import { httpClient } from './http.js';
import { withFixture } from './fallback.js';
import { sculpt } from '../json-sculpt/sculpt.js';
import { ItemSchema } from '../mappers/example.sculpt.js';
import { ITEMS_FIXTURE } from '../fixtures/items.js';

/** The resource's paths, in one place. */
const ENDPOINTS = Object.freeze({
  ITEMS: '/items',
});

/**
 * One page of items.
 *
 * @param {Object} [params]
 * @param {number} [params.limit=10]
 * @param {number} [params.offset=0]
 * @returns {Promise<{items: Array<Object>, total: number}>}
 *
 * @example
 * const { items, total } = await itemsAPI.list({ limit: 5 });
 */
const list = async ({ limit = 10, offset = 0 } = {}) => {
  const raw = await withFixture(
    () => httpClient.get(ENDPOINTS.ITEMS, { query: { limit, offset } }),
    () => ({ content: ITEMS_FIXTURE.slice(offset, offset + limit), total: ITEMS_FIXTURE.length })
  );
  return {
    items: sculpt.data({ data: raw?.content || [], to: ItemSchema }),
    total: raw?.total || 0,
  };
};

/**
 * One item by id. A 404 reaches the caller as an error with `status === 404`.
 *
 * @param {string|number} id
 * @returns {Promise<Object>}
 */
const get = async (id) => {
  const raw = await withFixture(
    () => httpClient.get(`${ENDPOINTS.ITEMS}/${encodeURIComponent(id)}`),
    () => ITEMS_FIXTURE.find((item) => String(item.id) === String(id)) || null
  );
  return raw ? sculpt.data({ data: raw, to: ItemSchema }) : null;
};

/**
 * Create an item.
 *
 * @param {Object} payload
 * @returns {Promise<Object>} the created item
 */
const create = async (payload) => {
  const raw = await withFixture(
    () => httpClient.post(ENDPOINTS.ITEMS, payload),
    () => ({ id: `fx-${Date.now()}`, status: 'AVAILABLE', ...payload })
  );
  return sculpt.data({ data: raw, to: ItemSchema });
};

export const itemsAPI = { list, get, create };
