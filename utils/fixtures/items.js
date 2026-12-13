// ============================================================================
// FIXTURES — items (the example resource).
//
// Fixtures serve ONLY under config.USE_MOCKS (see utils/apis/fallback.js).
// They mirror the WIRE shape, not the app's model, so the mapper runs on
// them exactly as it runs on the real response.
// ============================================================================

/** @type {ReadonlyArray<Object>} */
export const ITEMS_FIXTURE = Object.freeze([
  {
    id: 'it-001',
    title: 'Pass journée',
    description: 'Accès illimité pendant 24 heures.',
    status: 'AVAILABLE',
    price: 2000,
  },
  {
    id: 'it-002',
    title: 'Pass semaine',
    description: 'Sept jours, un seul paiement.',
    status: 'AVAILABLE',
    price: 10000,
  },
  {
    id: 'it-003',
    title: 'Pass découverte',
    description: 'Offert pour un premier essai.',
    status: 'SOLD_OUT',
    price: 0,
  },
]);
