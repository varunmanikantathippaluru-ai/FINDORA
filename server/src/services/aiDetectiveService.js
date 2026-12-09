import { getGeminiClient, getGeminiModel } from '../config/gemini.js';
import { AppError } from '../utils/errors.js';

const isServerlessRuntime = Boolean(
  process.env.NETLIFY ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.LAMBDA_TASK_ROOT ||
    process.env.SERVERLESS
);

const AI_TIMEOUT_MS =
  Number(process.env.AI_TIMEOUT_MS) || (isServerlessRuntime ? 9000 : 25000);

async function withTimeout(promise, ms = AI_TIMEOUT_MS) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new AppError(504, 'AI_TIMEOUT', 'AI analysis request timed out. Please retry.')
            ),
          ms
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function callGeminiWithRetry(ai, requestParams, timeoutMs = AI_TIMEOUT_MS) {
  const maxAttempts = timeoutMs > 12000 ? 2 : 1;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await withTimeout(ai.models.generateContent(requestParams), timeoutMs);
    } catch (err) {
      const msg = String(err?.message || '');
      const isTransient =
        err?.status === 429 ||
        err?.status === 503 ||
        msg.includes('429') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('503') ||
        msg.includes('UNAVAILABLE');
      if (attempt === 0 && maxAttempts > 1 && isTransient) {
        await new Promise((resolve) => setTimeout(resolve, 2500));
        continue;
      }
      throw err;
    }
  }
}

function parseGeminiJson(rawText, fallbackMessage) {
  if (!rawText || typeof rawText !== 'string') {
    throw new AppError(502, 'AI_EMPTY_RESPONSE', fallbackMessage);
  }
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      } catch {
        // Fall through to structured AI_PARSE_ERROR
      }
    }
    throw new AppError(502, 'AI_PARSE_ERROR', fallbackMessage);
  }
}

/**
 * Computes deterministic date proximity hints between lost and found dates.
 */
export function computeTemporalContext(lostDateStr, foundDateStr) {
  if (!lostDateStr || !foundDateStr) {
    return { daysApart: null, chronologyValid: true, note: 'Missing date on one report' };
  }
  const lostMs = Date.parse(lostDateStr);
  const foundMs = Date.parse(foundDateStr);
  if (Number.isNaN(lostMs) || Number.isNaN(foundMs)) {
    return { daysApart: null, chronologyValid: true, note: 'Unparseable date format' };
  }
  const diffDays = Math.round((foundMs - lostMs) / (1000 * 60 * 60 * 24));
  if (diffDays < -1) {
    return {
      daysApart: Math.abs(diffDays),
      chronologyValid: false,
      note: `Found date is ${Math.abs(diffDays)} day(s) BEFORE the reported lost date`,
    };
  }
  return {
    daysApart: Math.max(0, diffDays),
    chronologyValid: true,
    note:
      diffDays === 0
        ? 'Found on the same day as reported lost'
        : diffDays < 0
          ? 'Found within 1 day tolerance (timezone/memory variance)'
          : `Found ${diffDays} day(s) after reported lost date`,
  };
}

/**
 * Analyzes an uploaded item image (and public report metadata) using Gemini multimodal AI
 * to extract verifiable visual characteristics without fabricating details.
 */
export async function analyzeItemWithGemini(
  { buffer, mimeType, title, category, description, reportType },
  options = {}
) {
  const ai = options.client || getGeminiClient();
  const model = getGeminiModel();

  const prompt = `You are FINDORA Visual Intelligence, an impartial Forensic Visual Analyst for a Lost & Found platform.
Analyze the provided ${reportType.toUpperCase()} item report and ${buffer ? 'attached photograph' : 'text description (no photograph provided)'}.

STRICT EVIDENCE RULES:
1. Extract ONLY visual and descriptive characteristics actually visible in the photograph or explicitly stated in the text below.
2. NEVER invent, guess, or assume brand names, serial numbers, colors, or damage that cannot be directly observed.
3. If an attribute is not visible or not stated, explicitly state "Not visible / not stated".

Report Metadata:
- Title: ${title}
- Category: ${category}
- Public Description: ${description}

Return strict JSON matching this schema:
{
  "summary": "1-2 sentence objective visual summary based strictly on observed evidence",
  "primaryColors": ["string"],
  "brandOrModel": "string",
  "materialAndTexture": "string",
  "conditionAndWear": "string",
  "distinctiveFeatures": ["string"],
  "visibleText": ["string"],
  "searchTags": ["string"],
  "evidenceConfidence": "high" | "medium" | "low"
}`;

  const parts = [{ text: prompt }];
  if (buffer && mimeType) {
    parts.push({
      inlineData: {
        mimeType,
        data: buffer.toString('base64'),
      },
    });
  }

  try {
    const response = await callGeminiWithRetry(
      ai,
      {
        model,
        contents: [{ role: 'user', parts }],
        config: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      },
      options.timeoutMs
    );

    const parsed = parseGeminiJson(
      response.text,
      'Visual analysis service returned an unreadable response.'
    );

    return {
      summary: String(parsed.summary || '').trim(),
      primaryColors: Array.isArray(parsed.primaryColors) ? parsed.primaryColors.slice(0, 6) : [],
      brandOrModel: String(parsed.brandOrModel || 'Not clearly visible'),
      materialAndTexture: String(parsed.materialAndTexture || 'Not clearly visible'),
      conditionAndWear: String(parsed.conditionAndWear || 'Not clearly visible'),
      distinctiveFeatures: Array.isArray(parsed.distinctiveFeatures)
        ? parsed.distinctiveFeatures.slice(0, 8)
        : [],
      visibleText: Array.isArray(parsed.visibleText) ? parsed.visibleText.slice(0, 6) : [],
      searchTags: Array.isArray(parsed.searchTags) ? parsed.searchTags.slice(0, 10) : [],
      evidenceConfidence: ['high', 'medium', 'low'].includes(parsed.evidenceConfidence)
        ? parsed.evidenceConfidence
        : 'medium',
      analyzedAt: new Date().toISOString(),
      analyzedWithImage: Boolean(buffer),
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    console.error('[FINDORA AI Visual Extraction Error]', {
      code: err?.code || err?.status || 'AI_ERROR',
      message: err?.message,
    });
    throw new AppError(
      502,
      'AI_ANALYSIS_FAILED',
      'Visual analysis service is temporarily unavailable. Please try again.'
    );
  }
}

function tokenizeText(str) {
  if (!str) return new Set();
  return new Set(
    String(str)
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((tok) => tok.length >= 3)
  );
}

function countOverlap(setA, setB) {
  let count = 0;
  for (const token of setA) {
    if (setB.has(token)) count += 1;
  }
  return count;
}

/**
 * Deterministically pre-ranks opposite-type candidates before sending a bounded
 * shortlist to the AI matching engine. Never claims proof of a match.
 */
export function preRankCandidates(sourceItem, candidateItems, maxCandidates = 12) {
  if (!Array.isArray(candidateItems) || candidateItems.length === 0) return [];

  const sourceLocTokens = tokenizeText(sourceItem.location);
  const sourceTagTokens = new Set([
    ...tokenizeText(sourceItem.title),
    ...tokenizeText(sourceItem.description),
    ...tokenizeText((sourceItem.aiVisualAnalysis?.searchTags || []).join(' ')),
    ...tokenizeText((sourceItem.aiVisualAnalysis?.primaryColors || []).join(' ')),
    ...tokenizeText(sourceItem.aiVisualAnalysis?.brandOrModel),
  ]);

  const scored = candidateItems.map((candidate, index) => {
    let score = 0;

    if (sourceItem.category && candidate.category === sourceItem.category) {
      score += sourceItem.category === 'Other' ? 10 : 35;
    }

    const lostDate = sourceItem.type === 'lost' ? sourceItem.eventDate : candidate.eventDate;
    const foundDate = sourceItem.type === 'found' ? sourceItem.eventDate : candidate.eventDate;
    const temporal = computeTemporalContext(lostDate, foundDate);

    if (!temporal.chronologyValid) {
      score -= 30;
    } else if (temporal.daysApart !== null) {
      if (temporal.daysApart <= 3) score += 25;
      else if (temporal.daysApart <= 14) score += 15;
      else if (temporal.daysApart <= 30) score += 8;
      else score += 2;
    }

    const candLocTokens = tokenizeText(candidate.location);
    score += Math.min(24, countOverlap(sourceLocTokens, candLocTokens) * 8);

    const candTagTokens = new Set([
      ...tokenizeText(candidate.title),
      ...tokenizeText(candidate.description),
      ...tokenizeText((candidate.aiVisualAnalysis?.searchTags || []).join(' ')),
      ...tokenizeText((candidate.aiVisualAnalysis?.primaryColors || []).join(' ')),
      ...tokenizeText(candidate.aiVisualAnalysis?.brandOrModel),
    ]);
    score += Math.min(24, countOverlap(sourceTagTokens, candTagTokens) * 4);

    return { candidate, preRankScore: score, index };
  });

  scored.sort((a, b) => b.preRankScore - a.preRankScore || a.index - b.index);
  return scored.slice(0, maxCandidates).map((entry) => entry.candidate);
}

/**
 * Enforces deterministic temporal validation independently of AI-returned scores.
 */
export function enforceTemporalValidation(match, sourceItem, candidate) {
  const lostDate = sourceItem.type === 'lost' ? sourceItem.eventDate : candidate.eventDate;
  const foundDate = sourceItem.type === 'found' ? sourceItem.eventDate : candidate.eventDate;
  const temporal = computeTemporalContext(lostDate, foundDate);

  let overallScore = clampScore(match.overallScore);
  const breakdown = {
    visualScore: clampScore(match.breakdown?.visualScore),
    semanticScore: clampScore(match.breakdown?.semanticScore),
    locationScore: clampScore(match.breakdown?.locationScore),
    temporalScore: clampScore(match.breakdown?.temporalScore),
  };

  const discrepancies = Array.isArray(match.discrepancies)
    ? match.discrepancies.slice(0, 6)
    : [];
  let explanation =
    String(match.explanation || '').trim() ||
    'Advisory similarity assessment generated from available report fields. Ownership still requires verification.';
  let recommendation = ['strong_candidate', 'moderate_candidate', 'weak_candidate'].includes(
    match.recommendation
  )
    ? match.recommendation
    : overallScore >= 75
      ? 'strong_candidate'
      : overallScore >= 50
        ? 'moderate_candidate'
        : 'weak_candidate';

  if (!temporal.chronologyValid) {
    breakdown.temporalScore = Math.min(breakdown.temporalScore, 15);
    overallScore = Math.min(overallScore, 45);
    recommendation = 'weak_candidate';
    if (!discrepancies.some((d) => d.toLowerCase().includes('before'))) {
      discrepancies.unshift(temporal.note);
    }
    if (!explanation.toLowerCase().includes('chronolog') && !explanation.toLowerCase().includes('before')) {
      explanation = `${explanation} Temporal discrepancy: ${temporal.note}.`;
    }
  } else if (temporal.daysApart !== null && temporal.daysApart > 30) {
    breakdown.temporalScore = Math.min(breakdown.temporalScore, 55);
    if (!discrepancies.some((d) => d.toLowerCase().includes('day'))) {
      discrepancies.push(temporal.note);
    }
  }

  return {
    candidateId: match.candidateId,
    overallScore,
    breakdown,
    recommendation,
    matchedEvidence: Array.isArray(match.matchedEvidence) ? match.matchedEvidence.slice(0, 6) : [],
    discrepancies: discrepancies.slice(0, 6),
    explanation,
  };
}

/**
 * Compares a source item (lost or found) against opposite-type candidate items.
 * Evaluates visual features, semantic descriptions, location, and date proximity.
 * Never fabricates matching evidence and never auto-declares ownership.
 */
export async function investigateMatchesWithGemini(
  { sourceItem, candidateItems },
  options = {}
) {
  if (!candidateItems || candidateItems.length === 0) {
    return [];
  }

  const ai = options.client || getGeminiClient();
  const model = getGeminiModel();

  const shortlisted = preRankCandidates(sourceItem, candidateItems, 12);

  const normalizeItemForPrompt = (item) => ({
    id: item.id,
    type: item.type,
    title: item.title,
    category: item.category,
    description: item.description,
    location: item.location,
    eventDate: item.eventDate,
    aiVisualAnalysis: item.aiVisualAnalysis || null,
  });

  const enrichedCandidates = shortlisted.map((candidate) => {
    const lostDate = sourceItem.type === 'lost' ? sourceItem.eventDate : candidate.eventDate;
    const foundDate = sourceItem.type === 'found' ? sourceItem.eventDate : candidate.eventDate;
    return {
      ...normalizeItemForPrompt(candidate),
      temporalCheck: computeTemporalContext(lostDate, foundDate),
    };
  });

  const prompt = `You are FINDORA's AI Detective, an impartial Lost & Found investigator.
Compare the SOURCE REPORT against each CANDIDATE REPORT to identify genuine potential matches.

STRICT INVESTIGATION RULES:
1. NEVER invent or fabricate matching evidence. Every point in "matchedEvidence" MUST come directly from the provided fields.
2. Evaluate four distinct signals:
   - visualScore (0-100): alignment of colors, brand/model, material, distinctive visible features.
   - semanticScore (0-100): alignment of item category, function, and written descriptions.
   - locationScore (0-100): geographic / venue / transit proximity between lost and found locations.
   - temporalScore (0-100): chronological plausibility (found on or after lost date, close time window). Penalize heavily if found date precedes lost date by >1 day.
3. Compute overallScore (0-100) reflecting real likelihood — do NOT inflate scores for generic category matches alone.
4. Explicitly list "discrepancies" (differences, contradictions, or unverified gaps).
5. Return ONLY candidates with overallScore >= 25, sorted highest first (max 5).

SOURCE REPORT:
${JSON.stringify(normalizeItemForPrompt(sourceItem), null, 2)}

CANDIDATE REPORTS:
${JSON.stringify(enrichedCandidates, null, 2)}

Return strict JSON:
{
  "matches": [
    {
      "candidateId": "string",
      "overallScore": number,
      "breakdown": {
        "visualScore": number,
        "semanticScore": number,
        "locationScore": number,
        "temporalScore": number
      },
      "recommendation": "strong_candidate" | "moderate_candidate" | "weak_candidate",
      "matchedEvidence": ["string"],
      "discrepancies": ["string"],
      "explanation": "2-3 sentence transparent explanation citing exact evidence and noting ownership still requires verification"
    }
  ]
}`;

  try {
    const response = await callGeminiWithRetry(
      ai,
      {
        model,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: {
          temperature: 0.15,
          responseMimeType: 'application/json',
        },
      },
      options.timeoutMs
    );

    const parsed = parseGeminiJson(
      response.text,
      'Match investigation service returned an unreadable response.'
    );

    const candidateMap = new Map(shortlisted.map((c) => [c.id, c]));
    const rawMatches = Array.isArray(parsed.matches) ? parsed.matches : [];

    return rawMatches
      .filter((m) => m && candidateMap.has(m.candidateId))
      .map((m) => enforceTemporalValidation(m, sourceItem, candidateMap.get(m.candidateId)))
      .filter((m) => m.overallScore >= 25)
      .sort((a, b) => b.overallScore - a.overallScore)
      .slice(0, 5);
  } catch (err) {
    if (err instanceof AppError) throw err;
    console.error('[FINDORA AI Match Investigation Error]', {
      code: err?.code || err?.status || 'AI_ERROR',
      message: err?.message,
    });
    throw new AppError(
      502,
      'AI_MATCHING_FAILED',
      'Match investigation service is temporarily unavailable. Please try again.'
    );
  }
}

/**
 * Generates private ownership verification questions from protected identifying details
 * (never exposing the answers inside the questions).
 */
export async function generateVerificationQuestionsWithGemini(
  { lostItem, foundItem },
  options = {}
) {
  const ai = options.client || getGeminiClient();
  const model = getGeminiModel();

  const prompt = `You are FINDORA's Ownership Verification Specialist.
Generate 3 specific ownership verification questions to ask a claimant who believes the FOUND item belongs to them.

CRITICAL SECURITY RULES:
1. Base questions primarily on the PROTECTED PRIVATE DETAILS below (details NOT shown publicly).
2. NEVER leak, hint at, or reveal the protected answer inside the question text!
   - BAD: "Is the engraving 'Happy 21st' inside the band?"
   - GOOD: "Describe any custom engraving, inscription, or hidden marking on the inside of the item."
3. If protected details are sparse, ask about fine-grained non-public details (contents inside pockets, lockscreen/case interior, subtle wear location, purchase context).
4. Include an internal "expectedAnswerSummary" for the human reviewer (kept strictly server-side).

LOST ITEM REPORT:
- Title: ${lostItem.title}
- Category: ${lostItem.category}
- Public Description: ${lostItem.description}
- PROTECTED Lost Private Identifying Details: ${lostItem.privateDetails || 'None provided'}

FOUND ITEM REPORT:
- Title: ${foundItem.title}
- Category: ${foundItem.category}
- Public Description: ${foundItem.description}
- PROTECTED Found Private Observations: ${foundItem.privateObservations || 'None provided'}

Return strict JSON:
{
  "questions": [
    {
      "id": "q1",
      "question": "string",
      "category": "engraving_or_marking" | "contents" | "damage_detail" | "device_or_personal" | "context",
      "expectedAnswerSummary": "string (strictly internal for human moderator)"
    }
  ],
  "rubricSummary": "Short note summarizing what protected facts the reviewer should confirm"
}`;

  try {
    const response = await callGeminiWithRetry(
      ai,
      {
        model,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      },
      options.timeoutMs
    );

    const parsed = parseGeminiJson(
      response.text,
      'Verification question generator returned an unreadable response.'
    );

    const questions = Array.isArray(parsed.questions) ? parsed.questions.slice(0, 4) : [];
    if (questions.length === 0) {
      throw new AppError(502, 'AI_NO_QUESTIONS', 'Unable to generate verification questions.');
    }

    return {
      questions: questions.map((q, idx) => ({
        id: q.id || `q${idx + 1}`,
        question: String(q.question || '').trim(),
        category: String(q.category || 'identifying_detail'),
        expectedAnswerSummary: String(q.expectedAnswerSummary || '').trim(),
      })),
      rubricSummary: String(parsed.rubricSummary || '').trim(),
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    console.error('[FINDORA AI Verification Generation Error]', {
      code: err?.code || err?.status || 'AI_ERROR',
      message: err?.message,
    });
    throw new AppError(
      502,
      'AI_VERIFICATION_GEN_FAILED',
      'Verification question service is temporarily unavailable. Please try again.'
    );
  }
}

/**
 * Compares claimant answers against protected original information for the human moderator.
 * NEVER auto-approves or declares ownership — always outputs requiresHumanApproval: true.
 */
export async function evaluateClaimWithGemini(
  { questions, expectedPrivateContext, claimantAnswers },
  options = {}
) {
  const ai = options.client || getGeminiClient();
  const model = getGeminiModel();

  const qaPairs = questions.map((q) => ({
    questionId: q.id,
    question: q.question,
    expectedAnswerSummary: q.expectedAnswerSummary || 'Compare against protected notes below',
    claimantAnswer: claimantAnswers[q.id] || '(No answer provided)',
  }));

  const prompt = `You are FINDORA's Verification Auditor assisting a HUMAN MODERATOR.
Compare the claimant's answers against the protected original evidence from the Lost & Found reports.

CRITICAL GOVERNANCE RULES:
1. NEVER declare ownership automatically. You provide an advisory audit ONLY; a human reviewer makes the final decision.
2. Be objective and conservative. If the claimant is vague, evasive, or contradicts protected observations, flag it clearly.
3. Do not invent facts that are not in the protected evidence.

PROTECTED ORIGINAL EVIDENCE:
- Lost Report Private Identifying Details: ${expectedPrivateContext.lostPrivateDetails || 'None provided'}
- Found Report Private Observations: ${expectedPrivateContext.foundPrivateObservations || 'None provided'}
- Rubric Summary: ${expectedPrivateContext.rubricSummary || 'N/A'}

QUESTION & ANSWER COMPARISON:
${JSON.stringify(qaPairs, null, 2)}

Return strict JSON:
{
  "overallAlignmentScore": number,
  "recommendation": "strong_alignment" | "partial_alignment" | "mismatch",
  "summary": "2-3 sentence objective assessment for the human reviewer",
  "perQuestionAssessment": [
    {
      "questionId": "string",
      "verdict": "match" | "partial" | "mismatch" | "unverifiable",
      "reasoning": "string"
    }
  ]
}`;

  try {
    const response = await callGeminiWithRetry(
      ai,
      {
        model,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      },
      options.timeoutMs
    );

    const parsed = parseGeminiJson(
      response.text,
      'Claim evaluation service returned an unreadable response.'
    );

    return {
      overallAlignmentScore: clampScore(parsed.overallAlignmentScore),
      recommendation: ['strong_alignment', 'partial_alignment', 'mismatch'].includes(
        parsed.recommendation
      )
        ? parsed.recommendation
        : 'partial_alignment',
      summary: String(parsed.summary || '').trim(),
      perQuestionAssessment: Array.isArray(parsed.perQuestionAssessment)
        ? parsed.perQuestionAssessment
        : [],
      requiresHumanApproval: true,
      evaluatedAt: new Date().toISOString(),
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    console.error('[FINDORA AI Claim Evaluation Error]', {
      code: err?.code || err?.status || 'AI_ERROR',
      message: err?.message,
    });
    throw new AppError(
      502,
      'AI_EVALUATION_FAILED',
      'Claim evaluation service is temporarily unavailable. Please try again.'
    );
  }
}

function clampScore(value) {
  const num = Number(value);
  if (Number.isNaN(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num)));
}
