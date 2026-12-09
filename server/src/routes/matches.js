import { Router } from 'express';
import { getDb, FieldValue } from '../config/firebase.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { sanitizePublicItem, toIsoString } from '../utils/sanitize.js';
import { assertInvestigatorAccess } from '../middleware/auth.js';
import {
  investigateMatchesWithGemini,
  preRankCandidates,
} from '../services/aiDetectiveService.js';
import { createNotification } from '../services/notificationService.js';

const router = Router();
const MATCHES_COLLECTION = 'matches';
const ITEMS_COLLECTION = 'items';

async function hydrateMatches(matchDocs) {
  const db = getDb();
  const itemIds = new Set();

  matchDocs.forEach((doc) => {
    const d = doc.data();
    if (d.lostItemId) itemIds.add(d.lostItemId);
    if (d.foundItemId) itemIds.add(d.foundItemId);
  });

  const itemMap = new Map();
  if (itemIds.size > 0) {
    const refs = Array.from(itemIds).map((id) => db.collection(ITEMS_COLLECTION).doc(id));
    const docs = await db.getAll(...refs);
    docs.forEach((doc) => {
      if (doc.exists) {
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
    });
  }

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
    const { status } = req.query;

    const snap = await db
      .collection(MATCHES_COLLECTION)
      .orderBy('overallScore', 'desc')
      .limit(100)
      .get();

    let matches = await hydrateMatches(snap.docs);
    if (status && status !== 'all') {
      matches = matches.filter((m) => m.status === status);
    }

    res.json({ matches });
  })
);

router.post(
  '/investigate/:itemId',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const sourceDoc = await db.collection(ITEMS_COLLECTION).doc(req.params.itemId).get();

    if (!sourceDoc.exists) {
      throw new AppError(404, 'ITEM_NOT_FOUND', 'Source item report not found.');
    }

    const sourceRaw = sourceDoc.data();
    const sourceItem = sanitizePublicItem({ ...sourceRaw, id: sourceDoc.id });
    const targetType = sourceItem.type === 'lost' ? 'found' : 'lost';

    const candidatesSnap = await db
      .collection(ITEMS_COLLECTION)
      .where('type', '==', targetType)
      .limit(100)
      .get();

    const openCandidates = candidatesSnap.docs
      .map((doc) => sanitizePublicItem({ ...doc.data(), id: doc.id }))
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

    const savedMatches = [];
    for (const result of aiResults) {
      const lostItemId = sourceItem.type === 'lost' ? sourceItem.id : result.candidateId;
      const foundItemId = sourceItem.type === 'found' ? sourceItem.id : result.candidateId;
      const matchId = `${lostItemId}_${foundItemId}`;
      const matchRef = db.collection(MATCHES_COLLECTION).doc(matchId);
      const existingSnap = await matchRef.get();

      const candidateObj = candidateItems.find((c) => c.id === result.candidateId);
      const isDemo = Boolean(sourceItem.isDemo || candidateObj?.isDemo);

      const preservedStatus = existingSnap.exists
        ? existingSnap.data().status
        : 'pending';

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
        ...(existingSnap.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
      };

      await matchRef.set(payload, { merge: true });
      savedMatches.push(matchRef);

      if (!existingSnap.exists && result.overallScore >= 45) {
        const lostTitle =
          sourceItem.type === 'lost' ? sourceItem.title : candidateObj?.title || 'Lost Item';
        const foundTitle =
          sourceItem.type === 'found' ? sourceItem.title : candidateObj?.title || 'Found Item';

        await createNotification({
          type: 'new_match',
          title: `Potential Match Identified (${result.overallScore}% confidence)`,
          message: `AI Detective linked lost "${lostTitle}" with found "${foundTitle}". Ownership verification required.`,
          relatedItemId: sourceItem.id,
          relatedMatchId: matchId,
          severity: result.overallScore >= 75 ? 'high' : 'medium',
          isDemo,
          dedupeKey: `new_match:${matchId}`,
        });
      }
    }

    const hydratedDocs =
      savedMatches.length > 0 ? await db.getAll(...savedMatches) : [];
    const matches = await hydrateMatches(hydratedDocs.filter((d) => d.exists));

    res.json({
      investigatedCount: candidateItems.length,
      matches,
    });
  })
);

router.patch(
  '/:matchId/dismiss',
  asyncHandler(async (req, res) => {
    assertInvestigatorAccess(req);

    const db = getDb();
    const ref = db.collection(MATCHES_COLLECTION).doc(req.params.matchId);
    const doc = await ref.get();
    if (!doc.exists) {
      throw new AppError(404, 'MATCH_NOT_FOUND', 'Match record not found.');
    }

    await ref.update({
      status: 'dismissed',
      updatedAt: FieldValue.serverTimestamp(),
    });

    res.json({ ok: true, status: 'dismissed' });
  })
);

export default router;
