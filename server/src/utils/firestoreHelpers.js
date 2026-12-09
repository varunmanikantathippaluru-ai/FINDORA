import { sanitizePublicItem, toIsoString } from './sanitize.js';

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
