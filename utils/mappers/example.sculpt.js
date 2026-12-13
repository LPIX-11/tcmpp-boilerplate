// ============================================================================
// EXAMPLE SCULPT SCHEMAS
// Demonstrates how to use the sculpt transformation engine for API responses.
// Replace these with your actual API response schemas.
// ============================================================================

import { formatPrice } from '../formatters/money.js';
import { formatLongDate } from '../formatters/date.js';

/**
 * @fileoverview
 * Sculpt schemas map raw API JSON responses into clean, typed domain models.
 *
 * Syntax guide:
 * - '@link.path'        → Extract value at JSON path
 * - '@link.path::type'  → Extract + type cast (::number, ::string, ::date)
 * - (data) => value     → Custom transformation function
 * - { $map, $transform } → Array mapping
 *
 * @see {@link ../json-sculpt/sculpt.js} for the transformation engine
 */

// ============================================================================
// EXAMPLE: USER SCHEMA
// ============================================================================

/**
 * Maps a raw user object from the API to a clean User model.
 *
 * Raw API response:
 * {
 *   "user_id": "12345",
 *   "first_name": "John",
 *   "last_name": "Doe",
 *   "email_address": "john@example.com",
 *   "created_at": "2024-01-15T10:30:00",
 *   "profile": { "avatar_url": "https://...", "bio": "..." }
 * }
 *
 * @type {Object}
 */
export const UserSchema = {
  id: '@link.user_id',
  firstName: '@link.first_name',
  lastName: '@link.last_name',
  email: '@link.email_address',
  createdAt: '@link.created_at',
  avatarUrl: '@link.profile.avatar_url',
  bio: '@link.profile.bio',

  /**
   * Combines first and last name
   * @param {Object} data - Raw user object
   * @returns {string} Full name
   */
  fullName: (data) => {
    return [data.first_name, data.last_name].filter(Boolean).join(' ') || 'Inconnu';
  },

  /**
   * The creation date as the app displays dates (French, hand-rolled —
   * never Intl, see utils/formatters/date.js)
   * @param {Object} data - Raw user object
   * @returns {string} Formatted date
   */
  memberSince: (data) => formatLongDate(data.created_at),
};

// ============================================================================
// EXAMPLE: ITEM SCHEMA (used by utils/apis/index.js)
// ============================================================================

/**
 * Maps a raw item from a paginated API response to a display-ready model.
 *
 * @type {Object}
 */
export const ItemSchema = {
  id: '@link.id',
  title: '@link.title',
  description: '@link.description',
  status: '@link.status',
  price: '@link.price',

  /**
   * Determines if the item is available
   * @param {Object} data - Raw item object
   * @returns {boolean}
   */
  isAvailable: (data) => {
    if (typeof data.available === 'boolean') {
      return data.available;
    }
    return data.status === 'AVAILABLE';
  },

  /**
   * The price as the customer reads it: « 2 000 F », or « Gratuit »
   * @param {Object} data - Raw item object
   * @returns {string}
   */
  formattedPrice: (data) => formatPrice(data.price),
};

// ============================================================================
// USAGE (in an API module):
//
// import { sculpt } from '../json-sculpt/sculpt.js';
// import { UserSchema, ItemSchema } from '../mappers/example.sculpt.js';
//
// const user  = sculpt.data({ data: rawApiResponse, to: UserSchema });  // one object
// const items = sculpt.data({ data: rawItems, to: ItemSchema });        // an array
// ============================================================================
