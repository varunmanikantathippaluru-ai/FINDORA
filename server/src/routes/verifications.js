import { Router } from 'express';
import { z } from 'zod';
import { getDb, FieldValue } from '../config/firebase.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import {
  sanitizePublicItem,
  sanitizeVerificationForClaimant,
  toIsoString,
} from '../utils/sanitize.js';
import { assertValidDocId, fetchPublicItemsByIds } from '../utils/firestoreHelpers.js';
import { assertInvestigatorAccess } from '../middleware/auth.js';
import {
  generateVerificationQuestionsWithGemini,
  evaluateClaimWithGemini,
} from '../services/aiDetectiveService.js';
import { createNotification } from '../services/notificationService.js';
import { invalidateDashboardStatsCache } from './dashboard.js';

const router = Router();
const VERIFICATIONS_COLLECTION = 'verifications';
const MATCHES_COLLECTION = 'matches';
const ITEMS_COLLECTION = 'items';

const initiateSchema = z.object({
  matchId: z.string().trim().min(3),
  claimantName: z.string().trim().min(2, 'Claimant name is required').max(80),
  claimantContact: z.string().trim().min(3, 'Claimant contact is required').max(120),
});

const submitAnswersSchema = z.object({
  answers: z
    .record(
      z.string().trim().min(1).max(40),
      z.string().trim().min(1, 'Answer cannot be empty').max(1000)
    )
    .refine((obj) => Object.keys(obj).length >= 1 && Object.keys(obj).length <= 10, {
      message: 'Answers payload must contain between 1 and 10 entries.',
    }),
});

const reviewSchema = z.object({
  decision: z.enum(['approve', 'reject', 'mark_recovered']),
  reviewerName: z.string().trim().min(2, 'Reviewer name is required').max(80),
  reviewerNotes: z.string().trim().max(1000).optional().default(''),
});

async function attachPublicContext(db, verificationDocs, preloadedItems = null) {
  let itemMap = preloadedItems;
  if (!itemMap) {
    const itemIds = new Set();
    verificationDocs.forEach((doc) => {
      const d = typeof doc.data === 'function' ? doc.data() : doc;
      if (d.lostItemId) itemIds.add(d.lostItemId);
      if (d.foundItemId) itemIds.add(d.foundItemId);
    });
    itemMap = await fetchPublicItemsByIds(db, itemIds);
  }

  return verificationDocs.map((doc) => {
    const data = typeof doc.data === 'function' ? doc.data() : doc;
    const docId = doc.id || data.id;
    const safe = sanitizeVerificationForClaimant({
      ...data,
      id: docId,
      createdAt: toIsoString(data.createdAt),
      updatedAt: toIsoString(data.updatedAt),
      answersSubmittedAt: toIsoString(data.answersSubmittedAt),
      reviewedAt: toIsoString(data.reviewedAt),
      recoveredAt: toIsoString(data.recoveredAt),
    });

    return {
      ...safe,
      lostItem: itemMap.get(data.lostItemId) || null,
      foundItem: itemMap.get(data.foundItemId) || null,
    };
  });
}

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const db = getDb();
    const snap = await db
      .collection(VERIFICATIONS_COLLECTION)
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get();

    const verifications = await attachPublicContext(db, snap.docs);
    res.json({ verifications });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const verificationId = assertValidDocId(req.params.id, 'Verification');
    const db = getDb();
    const doc = await db.collection(VERIFICATIONS_COLLECTION).doc(verificationId).get();
    if (!doc.exists) {
      throw new AppError(404, 'VERIFICATION_NOT_FOUND', 'Verification case not found.');
    }
    const [enriched] = await attachPublicContext(db, [doc]);
    res.json({ verification: enriched });
  })
);

/**
 * Protected Human Moderator dossier: exposes protected original details,
 * expected answer summaries, claimant answers, and AI audit for human approval.
 */
router.get(
  '/:id/review-dossier',
  asyncHandler(async (req, res) => {
    assertInvestigatorAccess(req);
    const verificationId = assertValidDocId(req.params.id, 'Verification');

    const db = getDb();
    const doc = await db.collection(VERIFICATIONS_COLLECTION).doc(verificationId).get();
    if (!doc.exists) {
      throw new AppError(404, 'VERIFICATION_NOT_FOUND', 'Verification case not found.');
    }

    const data = doc.data();
    const [lostDoc, foundDoc] = await Promise.all([
      db.collection(ITEMS_COLLECTION).doc(data.lostItemId).get(),
      db.collection(ITEMS_COLLECTION).doc(data.foundItemId).get(),
    ]);

    res.json({
      dossier: {
        ...data,
        id: doc.id,
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
        answersSubmittedAt: toIsoString(data.answersSubmittedAt),
        reviewedAt: toIsoString(data.reviewedAt),
        recoveredAt: toIsoString(data.recoveredAt),
        lostItem: lostDoc.exists ? sanitizePublicItem({ ...lostDoc.data(), id: lostDoc.id }) : null,
        foundItem: foundDoc.exists
          ? sanitizePublicItem({ ...foundDoc.data(), id: foundDoc.id })
          : null,
      },
    });
  })
);

router.post(
  '/initiate',
  asyncHandler(async (req, res) => {
    const parsed = initiateSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid verification request.', parsed.error.flatten());
    }

    const { matchId: rawMatchId, claimantName, claimantContact } = parsed.data;
    const matchId = assertValidDocId(rawMatchId, 'Match');
    const db = getDb();

    const matchRef = db.collection(MATCHES_COLLECTION).doc(matchId);
    const matchSnap = await matchRef.get();
    if (!matchSnap.exists) {
      throw new AppError(404, 'MATCH_NOT_FOUND', 'Match record not found.');
    }

    const match = matchSnap.data();
    if (match.status === 'dismissed' || match.status === 'recovered') {
      throw new AppError(
        409,
        'MATCH_NOT_ELIGIBLE',
        'Verification cannot be initiated for a dismissed or recovered match.'
      );
    }

    const existingSnap = await db
      .collection(VERIFICATIONS_COLLECTION)
      .where('matchId', '==', matchId)
      .limit(1)
      .get();

    if (!existingSnap.empty) {
      const [existing] = await attachPublicContext(db, [existingSnap.docs[0]]);
      return res.json({ verification: existing, reused: true });
    }

    const [lostDoc, foundDoc] = await Promise.all([
      db.collection(ITEMS_COLLECTION).doc(match.lostItemId).get(),
      db.collection(ITEMS_COLLECTION).doc(match.foundItemId).get(),
    ]);

    if (!lostDoc.exists || !foundDoc.exists) {
      throw new AppError(404, 'ITEM_NOT_FOUND', 'Linked lost or found report no longer exists.');
    }

    const lostItem = { ...lostDoc.data(), id: lostDoc.id };
    const foundItem = { ...foundDoc.data(), id: foundDoc.id };

    const generated = await generateVerificationQuestionsWithGemini({
      lostItem,
      foundItem,
    });

    const verificationRef = db.collection(VERIFICATIONS_COLLECTION).doc();
    const isDemo = Boolean(match.isDemo || lostItem.isDemo || foundItem.isDemo);
    const nowIso = new Date().toISOString();

    const record = {
      id: verificationRef.id,
      matchId,
      lostItemId: lostItem.id,
      foundItemId: foundItem.id,
      claimantName,
      claimantContact,
      status: 'awaiting_claimant_answers',
      questions: generated.questions,
      expectedPrivateContext: {
        lostPrivateDetails: lostItem.privateDetails || '',
        foundPrivateObservations: foundItem.privateObservations || '',
        rubricSummary: generated.rubricSummary,
      },
      claimantAnswers: null,
      aiEvaluation: null,
      requiresHumanApproval: true,
      reviewerName: null,
      reviewerNotes: null,
      reviewedAt: null,
      isDemo,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    const batch = db.batch();
    batch.set(verificationRef, record);
    batch.update(matchRef, {
      status: 'verification_pending',
      verificationId: verificationRef.id,
      updatedAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();

    await createNotification({
      type: 'verification_request',
      title: 'Ownership Verification Initiated',
      message: `Private verification questions generated for "${foundItem.title}". Claimant "${claimantName}" must answer before human review.`,
      relatedItemId: foundItem.id,
      relatedMatchId: matchId,
      relatedVerificationId: verificationRef.id,
      severity: 'medium',
      isDemo,
    });
    invalidateDashboardStatsCache();

    const preloadedMap = new Map([
      [lostItem.id, sanitizePublicItem({ ...lostItem, createdAt: toIsoString(lostItem.createdAt), updatedAt: toIsoString(lostItem.updatedAt) })],
      [foundItem.id, sanitizePublicItem({ ...foundItem, createdAt: toIsoString(foundItem.createdAt), updatedAt: toIsoString(foundItem.updatedAt) })],
    ]);
    const [enriched] = await attachPublicContext(
      db,
      [{ ...record, createdAt: nowIso, updatedAt: nowIso }],
      preloadedMap
    );
    res.status(201).json({ verification: enriched });
  })
);

router.post(
  '/:id/submit',
  asyncHandler(async (req, res) => {
    const parsed = submitAnswersSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Please answer all verification questions.', parsed.error.flatten());
    }

    const verificationId = assertValidDocId(req.params.id, 'Verification');
    const db = getDb();
    const ref = db.collection(VERIFICATIONS_COLLECTION).doc(verificationId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppError(404, 'VERIFICATION_NOT_FOUND', 'Verification record not found.');
    }

    const verification = snap.data();
    if (verification.status === 'approved' || verification.status === 'recovered') {
      throw new AppError(400, 'ALREADY_APPROVED', 'This claim has already been approved.');
    }
    if (verification.status === 'rejected') {
      throw new AppError(
        409,
        'CLAIM_CLOSED',
        'Rejected verification claims are closed and cannot accept further answers.'
      );
    }

    const missingQuestion = (verification.questions || []).find(
      (q) => !parsed.data.answers[q.id] || !parsed.data.answers[q.id].trim()
    );
    if (missingQuestion) {
      throw new AppError(
        400,
        'INCOMPLETE_ANSWERS',
        `Please provide an answer for: "${missingQuestion.question}"`
      );
    }

    const aiEvaluation = await evaluateClaimWithGemini({
      questions: verification.questions || [],
      expectedPrivateContext: verification.expectedPrivateContext || {},
      claimantAnswers: parsed.data.answers,
    });

    const nowIso = new Date().toISOString();
    await ref.update({
      claimantAnswers: parsed.data.answers,
      aiEvaluation,
      status: 'awaiting_human_review',
      requiresHumanApproval: true,
      answersSubmittedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    await createNotification({
      type: 'claim_update',
      title: 'Claimant Answers Ready for Human Approval',
      message: `${verification.claimantName} submitted verification answers (AI alignment: ${aiEvaluation.overallAlignmentScore}%). Human approval required before recovery.`,
      relatedItemId: verification.foundItemId,
      relatedMatchId: verification.matchId,
      relatedVerificationId: verification.id,
      severity: 'high',
      isDemo: Boolean(verification.isDemo),
    });
    invalidateDashboardStatsCache();

    const [enriched] = await attachPublicContext(db, [
      {
        ...verification,
        id: snap.id,
        claimantAnswers: parsed.data.answers,
        aiEvaluation,
        status: 'awaiting_human_review',
        requiresHumanApproval: true,
        answersSubmittedAt: nowIso,
        updatedAt: nowIso,
      },
    ]);
    res.json({ verification: enriched });
  })
);

export function resolveReviewTransition(currentStatus, decision, hasClaimantAnswers) {
  if (currentStatus === 'recovered') {
    throw new AppError(
      409,
      'INVALID_STATUS_TRANSITION',
      'Recovered cases are closed and cannot transition back to approved or rejected.'
    );
  }

  if (currentStatus === 'rejected') {
    throw new AppError(
      409,
      'INVALID_STATUS_TRANSITION',
      'Rejected claims are closed and cannot be approved or marked recovered.'
    );
  }

  if ((decision === 'approve' || decision === 'mark_recovered') && !hasClaimantAnswers) {
    throw new AppError(
      400,
      'ANSWERS_REQUIRED_BEFORE_APPROVAL',
      'Claimant must submit verification answers before human approval.'
    );
  }

  if (currentStatus === 'approved' && decision === 'approve') {
    throw new AppError(
      409,
      'INVALID_STATUS_TRANSITION',
      'This claim has already been approved.'
    );
  }

  if (decision === 'approve') {
    return {
      nextVerificationStatus: 'approved',
      nextMatchStatus: 'approved',
      nextItemStatus: 'claim_approved',
    };
  }

  if (decision === 'mark_recovered') {
    return {
      nextVerificationStatus: 'recovered',
      nextMatchStatus: 'recovered',
      nextItemStatus: 'recovered',
    };
  }

  if (decision === 'reject') {
    return {
      nextVerificationStatus: 'rejected',
      nextMatchStatus: 'dismissed',
      nextItemStatus: null,
    };
  }

  throw new AppError(400, 'INVALID_REVIEW_DECISION', 'Unsupported review decision.');
}

/**
 * Human-in-the-loop approval gate.
 * Ownership is NEVER declared automatically by AI.
 */
router.post(
  '/:id/review',
  asyncHandler(async (req, res) => {
    assertInvestigatorAccess(req);

    const parsed = reviewSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid review payload.', parsed.error.flatten());
    }

    const verificationId = assertValidDocId(req.params.id, 'Verification');
    const { decision, reviewerName, reviewerNotes } = parsed.data;
    const db = getDb();
    const ref = db.collection(VERIFICATIONS_COLLECTION).doc(verificationId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppError(404, 'VERIFICATION_NOT_FOUND', 'Verification record not found.');
    }

    const verification = snap.data();
    const { nextVerificationStatus, nextMatchStatus, nextItemStatus } = resolveReviewTransition(
      verification.status,
      decision,
      Boolean(verification.claimantAnswers)
    );

    let notifTitle = '';
    let notifMessage = '';
    let notifSeverity = 'info';

    if (decision === 'approve') {
      notifTitle = 'Claim Approved by Human Investigator';
      notifMessage = `${reviewerName} approved ${verification.claimantName}'s ownership claim. Ready for physical handover.`;
      notifSeverity = 'high';
    } else if (decision === 'mark_recovered') {
      notifTitle = 'Case Closed — Item Recovered!';
      notifMessage = `${reviewerName} confirmed physical recovery and closed the case for ${verification.claimantName}.`;
      notifSeverity = 'high';
    } else if (decision === 'reject') {
      notifTitle = 'Claim Rejected After Human Review';
      notifMessage = `${reviewerName} rejected the ownership claim after reviewing protected evidence.`;
      notifSeverity = 'medium';
    }

    const batch = db.batch();
    batch.update(ref, {
      status: nextVerificationStatus,
      reviewerName,
      reviewerNotes,
      reviewedAt: FieldValue.serverTimestamp(),
      ...(decision === 'mark_recovered' ? { recoveredAt: FieldValue.serverTimestamp() } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    });

    if (verification.matchId) {
      batch.update(db.collection(MATCHES_COLLECTION).doc(verification.matchId), {
        status: nextMatchStatus,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    if (nextItemStatus) {
      if (verification.lostItemId) {
        batch.update(db.collection(ITEMS_COLLECTION).doc(verification.lostItemId), {
          status: nextItemStatus,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      if (verification.foundItemId) {
        batch.update(db.collection(ITEMS_COLLECTION).doc(verification.foundItemId), {
          status: nextItemStatus,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    }

    const nowIso = new Date().toISOString();
    await batch.commit();

    await createNotification({
      type: 'claim_update',
      title: notifTitle,
      message: notifMessage,
      relatedItemId: verification.foundItemId,
      relatedMatchId: verification.matchId,
      relatedVerificationId: verification.id,
      severity: notifSeverity,
      isDemo: Boolean(verification.isDemo),
    });
    invalidateDashboardStatsCache();

    const [enriched] = await attachPublicContext(db, [
      {
        ...verification,
        id: snap.id,
        status: nextVerificationStatus,
        reviewerName,
        reviewerNotes,
        reviewedAt: nowIso,
        ...(decision === 'mark_recovered' ? { recoveredAt: nowIso } : {}),
        updatedAt: nowIso,
      },
    ]);
    res.json({ verification: enriched });
  })
);

export default router;
