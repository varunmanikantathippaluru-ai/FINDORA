import crypto from 'crypto';
import { AppError } from '../utils/errors.js';

function constantTimeMatch(a, b) {
  const hashA = crypto.createHash('sha256').update(String(a)).digest();
  const hashB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Enforces investigator/moderator authorization on sensitive dossier, dismissal, and approval endpoints.
 * Fails closed in production when INVESTIGATOR_PASSCODE is not configured.
 */
export function assertInvestigatorAccess(req) {
  const configuredPasscode = process.env.INVESTIGATOR_PASSCODE?.trim();

  if (!configuredPasscode) {
    if (process.env.NODE_ENV === 'production') {
      throw new AppError(
        503,
        'INVESTIGATOR_AUTH_NOT_CONFIGURED',
        'Human review endpoints require INVESTIGATOR_PASSCODE to be configured in production.'
      );
    }
    return;
  }

  const provided = req.headers['x-investigator-passcode'];
  if (!provided || typeof provided !== 'string' || !constantTimeMatch(provided, configuredPasscode)) {
    throw new AppError(
      403,
      'INVALID_INVESTIGATOR_PASSCODE',
      'Valid investigator passcode header is required for human review actions.'
    );
  }
}
