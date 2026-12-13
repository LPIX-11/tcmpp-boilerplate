/**
 * outcome.js — what a failed host payment tells us about the money.
 *
 * Shared by every payment path of an app, so they all
 * agree on when a customer is definitively NOT debited. Reads the SDK's
 * `HostError.code` — never a message — except for the host's old duplicate
 * lock, which only its wording identifies.
 *
 * The rule is deliberately narrower than the SDK's: the SDK reads REFUSED
 * (« solde insuffisant », « PIN ») as unpaid, this keeps it uncertain and lets
 * the backend's verification say so. Guessing « unpaid » wrongly tells someone
 * their money is safe when it may not be; guessing « uncertain » wrongly only
 * costs a 30-second check.
 *
 * @module utils/payment/outcome
 */

/**
 * @readonly
 * @enum {string}
 */
export const PAYMENT_FAILURE = Object.freeze({
  /** The customer closed the host's payment sheet. Not debited. */
  CANCELLED: 'cancelled',
  /** The customer said no to « transaction identique — continuer ? ». Not debited. */
  DECLINED: 'declined',
  /** The payment never left the app (no host, invalid request). Not debited. */
  NOT_SENT: 'not_sent',
  /** The host's old identical-payment lock refused it (no txnid to retry). Not debited. */
  DUPLICATE_LOCK: 'duplicate_lock',
  /** Anything else: the money MAY have moved — the backend decides. */
  UNCERTAIN: 'uncertain',
});

/** The host's wordings for the identical-transaction lock. */
const DUPLICATE_WORDINGS = [/continuer\s*\??$/, /identique/, /similaire/, /m[êe]me transaction/];

/**
 * The host's own words for a failure, wherever they were put.
 * @param {Error} error
 * @returns {string}
 */
const wordsOf = (error) =>
  String(error?.hostMessage || error?.message || '')
    .toLowerCase()
    .trim();

/**
 * What a payment failure means for the money.
 * @param {Error} error - the SDK's HostError (or any rejection)
 * @returns {string} a PAYMENT_FAILURE value
 */
export function paymentFailure(error) {
  switch (error?.code) {
    case 'CANCELLED':
      return PAYMENT_FAILURE.CANCELLED;
    case 'DECLINED':
      return PAYMENT_FAILURE.DECLINED;
    case 'INVALID':
    case 'UNAVAILABLE':
      return PAYMENT_FAILURE.NOT_SENT;
    default:
      break;
  }
  const words = wordsOf(error);
  return DUPLICATE_WORDINGS.some((re) => re.test(words))
    ? PAYMENT_FAILURE.DUPLICATE_LOCK
    : PAYMENT_FAILURE.UNCERTAIN;
}

/**
 * Whether a payment failure leaves the customer definitively not debited.
 * @param {Error} error
 * @returns {boolean}
 */
export const isDefinitelyUnpaid = (error) => paymentFailure(error) !== PAYMENT_FAILURE.UNCERTAIN;
