import { AppError } from './errors.js';
import { sanitizePublicItem, toIsoString } from './sanitize.js';

const VALID_DOC_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * Validates route document IDs before passing to Firestore .doc(id)
 * to prevent slash path traversal or 500 internal errors.
 */
export function assertValidDocId(id, label = 'Document') {
  const clean = String(id || '').trim();
  if (!VALID_DOC_ID_RE.test(clean)) {
    throw new AppError(400, 'VALIDATION_ERROR', `Invalid ${label} ID format.`);
  }
  return clean;
}

/**
 * Batch-fetches item documents by ID and returns a Map of sanitized public items.
 * Consolidates shared hydration logic across match and verification routes.
 */
export async function fetchPublicItemsByIds(db, itemIds) {
  const uniqueIds = Array.from(new Set(Array.from(itemIds || []).filter(Boolean)));
  const itemMap = new Map();

  if (uniqueIds.length === 0) {
    return itemMap;
  }

  const refs = uniqueIds.map((id) => db.collection('items').doc(id));
  const docs = await db.getAll(...refs);

  for (const doc of docs) {
    if (!doc.exists) continue;
    const raw = doc.data();
    itemMap.set(
      doc.id,
      sanitizePublicItem({
        ...raw,
        id: doc.id,
        createdAt: toIsoString(raw.createdAt),
        updatedAt: toIsoString(raw.updatedAt),
      })
    );
  }

  return itemMap;
}
