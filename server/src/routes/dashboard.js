import { Router } from 'express';
import { getDb } from '../config/firebase.js';
import { asyncHandler } from '../utils/errors.js';
import { toIsoString } from '../utils/sanitize.js';

const router = Router();

router.get(
  '/stats',
  asyncHandler(async (_req, res) => {
    const db = getDb();

    const [
      lostAgg,
      foundAgg,
      recoveredItemsAgg,
      pendingMatchesAgg,
      verificationPendingAgg,
      approvedClaimsAgg,
      recoveredCasesAgg,
      awaitingReviewAgg,
      notificationsSnap,
    ] = await Promise.all([
      db.collection('items').where('type', '==', 'lost').count().get(),
      db.collection('items').where('type', '==', 'found').count().get(),
      db.collection('items').where('status', '==', 'recovered').count().get(),
      db.collection('matches').where('status', '==', 'pending').count().get(),
      db.collection('matches').where('status', '==', 'verification_pending').count().get(),
      db.collection('matches').where('status', '==', 'approved').count().get(),
      db.collection('matches').where('status', '==', 'recovered').count().get(),
      db.collection('verifications').where('status', '==', 'awaiting_human_review').count().get(),
      db.collection('notifications').orderBy('createdAt', 'desc').limit(10).get(),
    ]);

    const totalLost = lostAgg.data().count;
    const totalFound = foundAgg.data().count;
    const recoveredReports = recoveredItemsAgg.data().count;
    const pendingMatches = pendingMatchesAgg.data().count;
    const verificationPending = verificationPendingAgg.data().count;
    const approvedClaims = approvedClaimsAgg.data().count;
    const recoveredCases = recoveredCasesAgg.data().count;
    const awaitingHumanReview = awaitingReviewAgg.data().count;
    const potentialMatches =
      pendingMatches + verificationPending + approvedClaims + recoveredCases;

    const recentActivity = notificationsSnap.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        type: data.type,
        title: data.title,
        message: data.message,
        severity: data.severity || 'info',
        relatedItemId: data.relatedItemId || null,
        relatedMatchId: data.relatedMatchId || null,
        relatedVerificationId: data.relatedVerificationId || null,
        isDemo: Boolean(data.isDemo),
        createdAt: toIsoString(data.createdAt),
      };
    });

    res.json({
      counts: {
        totalLost,
        totalFound,
        potentialMatches,
        recoveredItems: recoveredCases,
        recoveredReports,
        pipeline: {
          pendingMatches,
          verificationPending,
          awaitingHumanReview,
          approvedClaims,
          recoveredCases,
        },
      },
      recentActivity,
    });
  })
);

export default router;
