import { getDb, FieldValue } from '../config/firebase.js';
import { AppError } from '../utils/errors.js';
import { toIsoString } from '../utils/sanitize.js';

const COLLECTION = 'notifications';

/**
 * Creates a persistent notification in Firestore.
 * When dedupeKey is provided, skips creation if an unread/matching alert with that key already exists.
 * Types: 'new_match' | 'verification_request' | 'claim_update' | 'case_activity'
 */
export async function createNotification({
  type,
  title,
  message,
  relatedItemId = null,
  relatedMatchId = null,
  relatedVerificationId = null,
  severity = 'info',
  isDemo = false,
  dedupeKey = null,
}) {
  const db = getDb();

  if (dedupeKey) {
    const existing = await db
      .collection(COLLECTION)
      .where('dedupeKey', '==', dedupeKey)
      .limit(1)
      .get();
    if (!existing.empty) {
      const doc = existing.docs[0];
      const data = doc.data();
      return {
        ...data,
        id: doc.id,
        createdAt: toIsoString(data.createdAt),
      };
    }
  }

  const docRef = db.collection(COLLECTION).doc();
  const payload = {
    id: docRef.id,
    type,
    title,
    message,
    relatedItemId,
    relatedMatchId,
    relatedVerificationId,
    severity,
    read: false,
    isDemo: Boolean(isDemo),
    ...(dedupeKey ? { dedupeKey } : {}),
    createdAt: FieldValue.serverTimestamp(),
  };

  await docRef.set(payload);
  return {
    ...payload,
    createdAt: new Date().toISOString(),
  };
}

export async function listNotifications(limit = 50) {
  const db = getDb();
  const snap = await db
    .collection(COLLECTION)
    .orderBy('createdAt', 'desc')
    .limit(limit)
    .get();

  return snap.docs.map((doc) => {
    const data = doc.data();
    return {
      ...data,
      id: doc.id,
      createdAt: toIsoString(data.createdAt),
    };
  });
}

export async function markNotificationRead(id, dbOverride = null) {
  const cleanId = String(id || '').trim();
  if (!cleanId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Notification ID is required.');
  }
  const db = dbOverride || getDb();
  const ref = db.collection(COLLECTION).doc(cleanId);
  const snap = await ref.get();
  if (!snap.exists) {
    throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
  }
  await ref.update({ read: true });
}

export async function markAllNotificationsRead() {
  const db = getDb();
  const unread = await db
    .collection(COLLECTION)
    .where('read', '==', false)
    .limit(200)
    .get();

  if (unread.empty) return 0;
  const batch = db.batch();
  unread.docs.forEach((doc) => batch.update(doc.ref, { read: true }));
  await batch.commit();
  return unread.size;
}
