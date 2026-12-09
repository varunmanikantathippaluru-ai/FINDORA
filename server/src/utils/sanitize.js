/**
 * Removes private identifying details and sensitive reporter metadata
 * before returning an item to public/list API consumers.
 */
export function sanitizePublicItem(item) {
  if (!item) return null;
  const {
    privateDetails,
    privateObservations,
    reporterContact,
    aiAnalysisError,
    ...publicFields
  } = item;

  const safeAnalysisError =
    publicFields.aiAnalysisStatus === 'failed' || aiAnalysisError
      ? 'Visual analysis could not be completed automatically.'
      : null;

  return {
    ...publicFields,
    aiAnalysisError: safeAnalysisError,
    hasPrivateContext: Boolean(
      (privateDetails && privateDetails.trim()) ||
        (privateObservations && privateObservations.trim())
    ),
  };
}

/**
 * Strips protected verification answers, expected rubrics, claimant contact info,
 * and detailed AI reasoning when returning verification payloads to claimants or list views.
 */
export function sanitizeVerificationForClaimant(verification) {
  if (!verification) return null;
  const {
    expectedPrivateContext,
    rubricSummary,
    claimantContact,
    claimantAnswers,
    reviewerNotes,
    aiEvaluation,
    ...rest
  } = verification;

  const safeQuestions = Array.isArray(rest.questions)
    ? rest.questions.map((q) => ({
        id: q.id,
        question: q.question,
        category: q.category || 'identifying_detail',
      }))
    : [];

  const safeAiEvaluation = aiEvaluation
    ? {
        overallAlignmentScore: aiEvaluation.overallAlignmentScore,
        recommendation: aiEvaluation.recommendation,
        requiresHumanApproval: true,
      }
    : null;

  return {
    ...rest,
    questions: safeQuestions,
    hasSubmittedAnswers: Boolean(claimantAnswers),
    aiEvaluation: safeAiEvaluation,
  };
}

/**
 * Normalizes Firestore Timestamp or Date objects to ISO strings.
 */
export function toIsoString(val) {
  if (!val) return null;
  if (typeof val === 'string') return val;
  if (typeof val.toDate === 'function') return val.toDate().toISOString();
  if (val instanceof Date) return val.toISOString();
  return null;
}
