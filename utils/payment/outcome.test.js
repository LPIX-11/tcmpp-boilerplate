// ============================================================================
// utils/payment/outcome.js — when a failed payment is definitively NOT a
// debit. Narrower than the SDK on purpose: REFUSED stays uncertain, the
// backend's reconcile says « no debit », not a guess on the host's words.
// ============================================================================

import { describe, it, expect } from 'vitest';
import { paymentFailure, isDefinitelyUnpaid, PAYMENT_FAILURE } from './outcome.js';

const hostError = (code, hostMessage = '') => Object.assign(new Error('x'), { code, hostMessage });

describe('paymentFailure', () => {
  it.each([
    ['CANCELLED', PAYMENT_FAILURE.CANCELLED],
    ['DECLINED', PAYMENT_FAILURE.DECLINED],
    ['INVALID', PAYMENT_FAILURE.NOT_SENT],
    ['UNAVAILABLE', PAYMENT_FAILURE.NOT_SENT],
  ])('%s → %s, definitively unpaid', (code, failure) => {
    expect(paymentFailure(hostError(code))).toBe(failure);
    expect(isDefinitelyUnpaid(hostError(code))).toBe(true);
  });

  it.each(['TIMEOUT', 'HOST_ERROR', 'REFUSED', undefined])('%s → uncertain', (code) => {
    expect(paymentFailure(hostError(code, 'Solde insuffisant'))).toBe(PAYMENT_FAILURE.UNCERTAIN);
    expect(isDefinitelyUnpaid(hostError(code))).toBe(false);
  });

  it.each([
    'Vous avez déjà effectué une transaction identique. Continuer ?',
    'Transaction similaire en cours',
    'Même transaction déjà effectuée',
  ])('the host’s old duplicate lock (« %s ») is unpaid', (words) => {
    expect(paymentFailure(hostError('HOST_ERROR', words))).toBe(PAYMENT_FAILURE.DUPLICATE_LOCK);
  });

  it('no error at all is uncertain, never unpaid', () => {
    expect(paymentFailure(undefined)).toBe(PAYMENT_FAILURE.UNCERTAIN);
  });
});
