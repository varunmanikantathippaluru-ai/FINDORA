import { Router } from 'express';
import { getDb, FieldValue } from '../config/firebase.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { sanitizePublicItem, toIsoString } from '../utils/sanitize.js';
import { assertValidDocId, fetchPublicItemsByIds } from '../utils/firestoreHelpers.js';
import { assertInvestigatorAccess } from '../middleware/auth.js';
import {
  investigateMatchesWithGemini,
  preRankCandidates,
} from '../services/aiDetectiveService.js';
import { createNotification } from '../services/notificationService.js';
import { invalidateDashboardStatsCache } from './dashboard.js';

const router = Router();
const MATCHES_COLLECTION = 'matches';
const ITEMS_COLLECTION = 'items';
const ALLOWED_MATCH_STATUSES = new Set([
  'all',
  'pending',
  'verification_pending',
  'approved',
  'recovered',
  'dismissed',
]);

async function hydrateMatches(db, matchDocs) {
  const itemIds = new Set();
  matchDocs.forEach((doc) => {
    const d = doc.data();
    if (d.lostItemId) itemIds.add(d.lostItemId);
    if (d.foundItemId) itemIds.add(d.foundItemId);
  });

  const itemMap = await fetchPublicItemsByIds(db, itemIds);

  return matchDocs.map((doc) => {
    const data = doc.data();
    return {
      ...data,
      id: doc.id,
      createdAt: toIsoString(data.createdAt),
      updatedAt: toIsoString(data.updatedAt),
      lostItem: itemMap.get(data.lostItemId) || null,
      foundItem: itemMap.get(data.foundItemId) || null,
    };
  });
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const { status = 'all', limit } = req.query;
    const cleanStatus = String(status || 'all').trim();
    if (!ALLOWED_MATCH_STATUSES.has(cleanStatus)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid match status filter.');
    }
    const parsedLimit = Math.min(100, Math.max(1, Number(limit) || 100));

    // Single-field orderBy avoids composite index requirement while status filtering runs safely in memory
    const snap = await db
      .collection(MATCHES_COLLECTION)
      .orderBy('overallScore', 'desc')
      .limit(100)
      .get();

    const filteredDocs =
      cleanStatus === 'all'
        ? snap.docs
        : snap.docs.filter((doc) => doc.data()?.status === cleanStatus);

    const matches = await hydrateMatches(db, filteredDocs.slice(0, parsedLimit));

    res.json({ matches });
  })
);

router.post(
  '/investigate/:itemId',
  asyncHandler(async (req, res) => {
    const itemId = assertValidDocId(req.params.itemId, 'Item');
    const db = getDb();
    const sourceDoc = await db.collection(ITEMS_COLLECTION).doc(itemId).get();

    if (!sourceDoc.exists) {
      throw new AppError(404, 'ITEM_NOT_FOUND', 'Source item report not found.');
    }

    const sourceRaw = sourceDoc.data();
    const sourceItem = sanitizePublicItem({
      ...sourceRaw,
      id: sourceDoc.id,
      createdAt: toIsoString(sourceRaw.createdAt),
      updatedAt: toIsoString(sourceRaw.updatedAt),
    });
    const targetType = sourceItem.type === 'lost' ? 'found' : 'lost';

    const candidatesSnap = await db
      .collection(ITEMS_COLLECTION)
      .where('type', '==', targetType)
      .limit(100)
      .get();

    const openCandidates = candidatesSnap.docs
      .map((doc) => {
        const d = doc.data();
        return sanitizePublicItem({
          ...d,
          id: doc.id,
          createdAt: toIsoString(d.createdAt),
          updatedAt: toIsoString(d.updatedAt),
        });
      })
      .filter((item) => item.status !== 'recovered');

    if (openCandidates.length === 0) {
      return res.json({
        investigatedCount: 0,
        matches: [],
        message: `No open ${targetType} reports are currently available to compare against.`,
      });
    }

    const candidateItems = preRankCandidates(sourceItem, openCandidates, 12);

    const aiResults = await investigateMatchesWithGemini({
      sourceItem,
      candidateItems,
    });

    if (aiResults.length === 0) {
      return res.json({
        investigatedCount: candidateItems.length,
        matches: [],
      });
    }

    const candidateMap = new Map(candidateItems.map((c) => [c.id, c]));
    const matchEntries = aiResults.map((result) => {
      const lostItemId = sourceItem.type === 'lost' ? sourceItem.id : result.candidateId;
      const foundItemId = sourceItem.type === 'found' ? sourceItem.id : result.candidateId;
      const matchId = `${lostItemId}_${foundItemId}`;
      return {
        result,
        lostItemId,
        foundItemId,
        matchId,
        ref: db.collection(MATCHES_COLLECTION).doc(matchId),
      };
    });

    // Single batch read instead of sequential per-match reads
    const existingSnaps = await db.getAll(...matchEntries.map((e) => e.ref));
    const nowIso = new Date().toISOString();
    const batch = db.batch();
    const notifPromises = [];
    const hydratedMatches = [];

    matchEntries.forEach((entry, idx) => {
      const { result, lostItemId, foundItemId, matchId, ref } = entry;
      const existingSnap = existingSnaps[idx];
      const existingData = existingSnap?.exists ? existingSnap.data() : null;
      const candidateObj = candidateMap.get(result.candidateId);
      const isDemo = Boolean(sourceItem.isDemo || candidateObj?.isDemo);
      const preservedStatus = existingData ? existingData.status : 'pending';

      const payload = {
        id: matchId,
        lostItemId,
        foundItemId,
        overallScore: result.overallScore,
        breakdown: result.breakdown,
        recommendation: result.recommendation,
        matchedEvidence: result.matchedEvidence,
        discrepancies: result.discrepancies,
        explanation: result.explanation,
        status: preservedStatus,
        requiresHumanApproval: true,
        isDemo,
        updatedAt: FieldValue.serverTimestamp(),
        ...(existingData ? {} : { createdAt: FieldValue.serverTimestamp() }),
      };

      batch.set(ref, payload, { merge: true });

      if (!existingData && result.overallScore >= 45) {
        const lostTitle =
          sourceItem.type === 'lost' ? sourceItem.title : candidateObj?.title || 'Lost Item';
        const foundTitle =
          sourceItem.type === 'found' ? sourceItem.title : candidateObj?.title || 'Found Item';

        notifPromises.push(
          createNotification({
            type: 'new_match',
            title: `Potential Match Identified (${result.overallScore}% confidence)`,
            message: `AI Detective linked lost "${lostTitle}" with found "${foundTitle}". Ownership verification required.`,
            relatedItemId: sourceItem.id,
            relatedMatchId: matchId,
            severity: result.overallScore >= 75 ? 'high' : 'medium',
            isDemo,
            dedupeKey: `new_match:${matchId}`,
          })
        );
      }

      hydratedMatches.push({
        ...payload,
        createdAt: existingData ? toIsoString(existingData.createdAt) : nowIso,
        updatedAt: nowIso,
        lostItem: sourceItem.type === 'lost' ? sourceItem : candidateObj || null,
        foundItem: sourceItem.type === 'found' ? sourceItem : candidateObj || null,
      });
    });

    await batch.commit();
    if (notifPromises.length > 0) {
      await Promise.all(notifPromises);
    }
    invalidateDashboardStatsCache();

    res.json({
      investigatedCount: candidateItems.length,
      matches: hydratedMatches,
    });
  })
);

router.patch(
  '/:matchId/dismiss',
  asyncHandler(async (req, res) => {
    assertInvestigatorAccess(req);
    const matchId = assertValidDocId(req.params.matchId, 'Match');

    const db = getDb();
    const ref = db.collection(MATCHES_COLLECTION).doc(matchId);
    const doc = await ref.get();
    if (!doc.exists) {
      throw new AppError(404, 'MATCH_NOT_FOUND', 'Match record not found.');
    }

    await ref.update({
      status: 'dismissed',
      updatedAt: FieldValue.serverTimestamp(),
    });
    invalidateDashboardStatsCache();

    res.json({ ok: true, status: 'dismissed' });
  })
);

export default router;
