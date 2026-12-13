// ============================================================================
// HTTP CLIENT
// wx.request wrapper with a unified response shape, session tracking, the
// platform's attribution headers and automatic authentication.
// ============================================================================

import { config } from '../config.js';
import { HTTP_CONFIG } from '../constants/index.js';
// Circular with auth.js (auth sets our token/base) — resolved at call time.
import { auth, invalidateToken } from './auth.js';
import { noteServerDate } from '../services/clock.js';

/**
 * Generates a random session ID for request tracking.
 * @returns {string} Session ID (e.g., "APP-a1b2c3d4")
 */
const generateSessionId = () => {
  const random = Math.random().toString(36).substring(2, 10);
  return `${HTTP_CONFIG.SESSION_PREFIX}-${random}`;
};

/**
 * The sentence a failed call carries. Sonatel services answer RFC 7807
 * problem details (`detail` is the human line); validation failures may add
 * an `errors` map by field. A body that is not JSON (seen live: a detail
 * quoting a name breaks the document, or the server cuts the body short)
 * still yields its detail rather than « [object Object] » or nothing.
 * @param {any} data - the response body, parsed or raw
 * @returns {string}
 */
export const messageOf = (data) => {
  const fallback = 'Request failed';
  if (typeof data === 'string') {
    const match = data.match(/"detail"\s*:\s*"([\s\S]*?)"\s*\n?\s*}\s*$/);
    if (match) {
      return match[1].trim();
    }
    // A document the server cut short INSIDE the detail: what reached us is
    // still the server's own words; keep them.
    const cut = data.match(/"detail"\s*:\s*"([\s\S]*)$/);
    const partial = cut ? cut[1].replace(/["\s}]+$/, '').trim() : '';
    return partial || fallback;
  }
  if (!data || typeof data !== 'object') {
    return fallback;
  }
  if (typeof data.detail === 'string' && data.detail.trim()) {
    return data.detail.trim();
  }
  const errors = data.errors;
  if (errors && typeof errors === 'object') {
    const parts = Array.isArray(errors)
      ? errors.map(String)
      : Object.keys(errors).map((field) => `${field}: ${errors[field]}`);
    if (parts.length) {
      return parts.join(' · ');
    }
  }
  if (typeof data.message === 'string' && data.message.trim()) {
    return data.message.trim();
  }
  return (typeof data.title === 'string' && data.title.trim()) || fallback;
};

/**
 * A typed API client for the backend. Every request awaits `auth()` first,
 * so the token is renewed automatically and the broker's base URL applies
 * from the very first call.
 *
 * @class HttpClient
 */
export class HttpClient {
  #base = config.BASE_URL;
  #token = null;
  #msisdn = null;
  #actingRole = null;
  #organisationId = null;
  #sessionId = generateSessionId();
  #requestCount = 0;

  /**
   * Sets a runtime token for authorization.
   * @param {string} token - Access token.
   */
  setToken(token) {
    this.#token = token;
  }

  /**
   * Sets the upstream API base URL — the auth broker returns it per appId at
   * session exchange (config.BASE_URL is only the pre-auth default).
   * @param {string} url - Absolute base URL, no trailing slash.
   */
  setBaseUrl(url) {
    if (url) {
      this.#base = url.replace(/\/+$/, '');
    }
  }

  /**
   * Sets the customer's msisdn so every subsequent request carries it. Called
   * once at boot from app.js after nativeService.getUserInfos() resolves.
   * @param {string} msisdn - Customer msisdn.
   */
  setMsisdn(msisdn) {
    this.#msisdn = msisdn;
  }

  /**
   * The host user's msisdn, null before boot resolved it.
   * @returns {string|null}
   */
  getMsisdn() {
    return this.#msisdn;
  }

  /**
   * Sets the role this client is currently acting in (an app-defined value,
   * e.g. CUSTOMER / AGENT). Two roles under one msisdn and one machine token
   * are indistinguishable on the wire without it. Null sends nothing.
   * @param {string|null} role
   */
  setActingRole(role) {
    this.#actingRole = role || null;
  }

  /**
   * Sets the organisation the actor acts for BY DEFAULT, as an attribution
   * header. Distinct from an `organisationId` QUERY param an endpoint may
   * require: that one scopes the read, this one says on whose behalf the
   * call is made. A call about ONE organisation passes
   * `options.organisationId` instead, which wins for that call.
   * @param {number|string|null} organisationId
   */
  setOrganisationId(organisationId) {
    this.#organisationId =
      organisationId === null || organisationId === undefined ? null : String(organisationId);
  }

  /**
   * Resets the session (new session ID, reset request counter).
   */
  resetSession() {
    this.#sessionId = generateSessionId();
    this.#requestCount = 0;
  }

  /**
   * Executes a GET request.
   * @param {string} path
   * @param {Object} [options]
   * @returns {Promise<Object>} Unified response
   */
  async get(path, options = {}) {
    const query = options.query ? '?' + new URLSearchParams(options.query).toString() : '';
    return this.#request(`${path}${query}`, 'GET', null, options);
  }

  /**
   * Executes a POST request.
   * @param {string} path
   * @param {any} body
   * @param {Object} [options]
   * @returns {Promise<Object>} Unified response
   */
  async post(path, body, options = {}) {
    return this.#request(path, 'POST', body, options);
  }

  /**
   * Executes a PUT request.
   * @param {string} path
   * @param {any} body
   * @param {Object} [options]
   * @returns {Promise<Object>} Unified response
   */
  async put(path, body, options = {}) {
    return this.#request(path, 'PUT', body, options);
  }

  /**
   * Executes a PATCH request.
   * @param {string} path
   * @param {any} body
   * @param {Object} [options]
   * @returns {Promise<Object>} Unified response
   */
  async patch(path, body, options = {}) {
    return this.#request(path, 'PATCH', body, options);
  }

  /**
   * Executes a DELETE request.
   * @param {string} path
   * @param {Object} [options]
   * @returns {Promise<Object>} Unified response
   */
  async delete(path, options = {}) {
    const query = options.query ? '?' + new URLSearchParams(options.query).toString() : '';
    return this.#request(`${path}${query}`, 'DELETE', null, options);
  }

  /**
   * Internal request wrapper.
   * @private
   * @param {string} url
   * @param {'GET'|'POST'|'PUT'|'PATCH'|'DELETE'} method
   * @param {any} [body]
   * @param {Object} options
   * @returns {Promise<Object>}
   */
  async #request(url, method, body, options = {}) {
    try {
      return await this.#send(url, method, body, options);
    } catch (err) {
      // A 401 is the GATEWAY refusing the token (revoked, rotated, a clock
      // gone wrong): nothing reached the service, so the call is replayed
      // once on a fresh token — a POST included. A second 401 is surfaced.
      if (err && err.status === 401 && !options.retriedAuth) {
        invalidateToken(err.refusedToken || null);
        return this.#send(url, method, body, { ...options, retriedAuth: true });
      }
      throw err;
    }
  }

  /**
   * One attempt on the wire.
   * @private
   * @param {string} url
   * @param {'GET'|'POST'|'PUT'|'PATCH'|'DELETE'} method
   * @param {any} [body]
   * @param {Object} options
   * @returns {Promise<Object>}
   */
  async #send(url, method, body, options = {}) {
    // Ensure a valid broker token before firing — auth() is cached in-memory
    // and single-flight, so this renews automatically near expiry. The URL is
    // composed AFTER auth so the broker-returned baseUrl applies from the
    // very first call.
    await auth();

    this.#requestCount++;
    const requestId = `${this.#sessionId}-${this.#requestCount}`;
    const fullUrl = `${this.#base}${url}`;
    // On whose behalf: the organisation this call is about, else the default.
    const actingOrg =
      options.organisationId !== undefined && options.organisationId !== null
        ? String(options.organisationId)
        : this.#organisationId;

    const sentToken = this.#token;
    return new Promise((resolve, reject) => {
      wx.request({
        method,
        url: fullUrl,
        data: body ?? undefined,
        timeout: options.config?.timeout || HTTP_CONFIG.DEFAULT_TIMEOUT_MS,
        header: {
          ...(this.#token ? { Authorization: `Bearer ${this.#token}` } : {}),
          ...(this.#msisdn ? { [HTTP_CONFIG.HEADER_CUSTOMER_MSISDN]: this.#msisdn } : {}),
          ...(this.#msisdn ? { [HTTP_CONFIG.HEADER_ACTING_USER]: this.#msisdn } : {}),
          ...(this.#actingRole ? { [HTTP_CONFIG.HEADER_ACTING_ROLE]: this.#actingRole } : {}),
          ...(actingOrg ? { [HTTP_CONFIG.HEADER_ACTING_ORG]: actingOrg } : {}),
          [HTTP_CONFIG.HEADER_CHANNEL]: HTTP_CONFIG.CHANNEL,
          'Content-Type': options.contentType || 'application/json',
          [HTTP_CONFIG.HEADER_CLIENT_REF]: this.#sessionId,
          [HTTP_CONFIG.HEADER_REQUEST_ID]: requestId,
          ...(options.config?.headers || {}),
          ...(options.headers || {}),
        },
        success({ statusCode, data, header }) {
          // The gateway's clock, for anything time-based (services/clock.js).
          noteServerDate(header && (header.Date || header.date));
          const success = statusCode >= 200 && statusCode < 300;
          const payload = {
            success,
            data: success ? data : null,
            error: success ? null : { code: statusCode, message: messageOf(data) },
            headers: header,
            status: statusCode,
            ...(statusCode === 401 ? { refusedToken: sentToken } : {}),
          };

          if (success) {
            resolve(payload);
            return;
          }
          reject(payload);
        },
        fail(err) {
          reject({
            success: false,
            data: null,
            error: { message: err.errMsg },
            headers: {},
            status: 0,
          });
        },
      });
    });
  }
}

export const httpClient = new HttpClient();
