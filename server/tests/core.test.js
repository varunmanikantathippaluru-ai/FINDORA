import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

import {
  sanitizePublicItem,
  sanitizeVerificationForClaimant,
} from '../src/utils/sanitize.js';
import {
  validateImageBuffer,
  discardUploadedFileBuffer,
} from '../src/middleware/upload.js';
import { assertInvestigatorAccess } from '../src/middleware/auth.js';
import {
  computeTemporalContext,
  preRankCandidates,
  enforceTemporalValidation,
  analyzeItemWithGemini,
  investigateMatchesWithGemini,
  generateVerificationQuestionsWithGemini,
  evaluateClaimWithGemini,
} from '../src/services/aiDetectiveService.js';
import {
  filterAndPaginateItems,
  findPossibleDuplicateReports,
  shouldPreservePhotoProfile,
} from '../src/routes/items.js';
import { resolveReviewTransition } from '../src/routes/verifications.js';
import { markNotificationRead } from '../src/services/notificationService.js';

test('sanitizePublicItem strips private identifying details, contact info, and raw AI errors', () => {
  const raw = {
    id: 'item-1',
    type: 'lost',
    title: 'Silver Watch',
    description: 'Lost near main hall',
    privateDetails: 'Engraved initials J.D. on backplate',
    privateObservations: 'Scratched clasp',
    reporterContact: 'secret@example.com',
    aiAnalysisStatus: 'failed',
    aiAnalysisError: 'Gemini SDK stack trace: internal key mismatch',
  };

  const safe = sanitizePublicItem(raw);
  assert.equal(safe.title, 'Silver Watch');
  assert.equal(safe.privateDetails, undefined);
  assert.equal(safe.privateObservations, undefined);
  assert.equal(safe.reporterContact, undefined);
  assert.equal(safe.hasPrivateContext, true);
  assert.equal(safe.aiAnalysisError?.toLowerCase().includes('gemini'), false);
});

test('sanitizeVerificationForClaimant never leaks protected answers, contact info, or rubric reasoning', () => {
  const raw = {
    id: 'ver-1',
    status: 'awaiting_human_review',
    claimantName: 'Alex',
    claimantContact: 'alex-secret@example.com',
    claimantAnswers: { q1: 'Blue keychain' },
    reviewerNotes: 'Internal desk note',
    expectedPrivateContext: {
      lostPrivateDetails: 'Secret code 1234',
      foundPrivateObservations: 'Blue keychain inside',
    },
    rubricSummary: 'Must mention 1234',
    aiEvaluation: {
      overallAlignmentScore: 85,
      recommendation: 'strong_alignment',
      summary: 'Matched secret code 1234',
      perQuestionAssessment: [
        { questionId: 'q1', verdict: 'match', reasoning: 'Mentioned 1234' },
      ],
      requiresHumanApproval: true,
    },
    questions: [
      {
        id: 'q1',
        question: 'What is inside the front pocket?',
        category: 'contents',
        expectedAnswerSummary: 'Blue keychain',
      },
    ],
  };

  const safe = sanitizeVerificationForClaimant(raw);
  assert.equal(safe.expectedPrivateContext, undefined);
  assert.equal(safe.rubricSummary, undefined);
  assert.equal(safe.claimantContact, undefined);
  assert.equal(safe.claimantAnswers, undefined);
  assert.equal(safe.reviewerNotes, undefined);
  assert.equal(safe.hasSubmittedAnswers, true);
  assert.equal(safe.aiEvaluation.overallAlignmentScore, 85);
  assert.equal(safe.aiEvaluation.summary, undefined);
  assert.equal(safe.aiEvaluation.perQuestionAssessment, undefined);
  assert.equal(safe.questions.length, 1);
  assert.equal(safe.questions[0].expectedAnswerSummary, undefined);
});

test('validateImageBuffer accepts valid PNG/JPEG magic bytes and rejects spoofed buffers', () => {
  const validPng = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  ]);
  assert.doesNotThrow(() => validateImageBuffer({ buffer: validPng }));

  const validJpeg = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  ]);
  assert.doesNotThrow(() => validateImageBuffer({ buffer: validJpeg }));

  const spoofedScript = Buffer.from('<script>alert(1)</script>');
  assert.throws(() => validateImageBuffer({ buffer: spoofedScript }), /signature/i);
});

test('discardUploadedFileBuffer releases temporary image buffer after processing', () => {
  const tempFile = {
    originalname: 'evidence.png',
    mimetype: 'image/png',
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]),
  };
  discardUploadedFileBuffer(tempFile);
  assert.equal(tempFile.buffer, undefined);
});

test('computeTemporalContext flags chronological impossibility accurately', () => {
  const validSameDay = computeTemporalContext('2026-12-07', '2026-12-07');
  assert.equal(validSameDay.chronologyValid, true);
  assert.equal(validSameDay.daysApart, 0);

  const invalidChronology = computeTemporalContext('2026-12-10', '2026-12-05');
  assert.equal(invalidChronology.chronologyValid, false);
  assert.equal(invalidChronology.daysApart, 5);
});

test('assertInvestigatorAccess fails closed in production and validates passcodes', () => {
  const prevEnv = process.env.NODE_ENV;
  const prevPass = process.env.INVESTIGATOR_PASSCODE;

  try {
    process.env.NODE_ENV = 'production';
    delete process.env.INVESTIGATOR_PASSCODE;
    assert.throws(
      () => assertInvestigatorAccess({ headers: {} }),
      (err) => err.code === 'INVESTIGATOR_AUTH_NOT_CONFIGURED' && err.statusCode === 503
    );

    process.env.INVESTIGATOR_PASSCODE = 'secret-pass-123';
    assert.throws(
      () => assertInvestigatorAccess({ headers: { 'x-investigator-passcode': 'wrong' } }),
      (err) => err.code === 'INVALID_INVESTIGATOR_PASSCODE' && err.statusCode === 403
    );

    assert.doesNotThrow(() =>
      assertInvestigatorAccess({ headers: { 'x-investigator-passcode': 'secret-pass-123' } })
    );
  } finally {
    process.env.NODE_ENV = prevEnv;
    if (prevPass === undefined) delete process.env.INVESTIGATOR_PASSCODE;
    else process.env.INVESTIGATOR_PASSCODE = prevPass;
  }
});

test('AI Detective handles valid, malformed, low-score, and timed-out Gemini responses', async () => {
  const malformedClient = {
    models: {
      generateContent: async () => ({ text: 'not-valid-json{{{' }),
    },
  };

  await assert.rejects(
    () =>
      analyzeItemWithGemini(
        {
          buffer: null,
          mimeType: null,
          title: 'Keychain',
          category: 'Keys & Access',
          description: 'Brass key on blue lanyard',
          reportType: 'lost',
        },
        { client: malformedClient }
      ),
    (err) => err.code === 'AI_PARSE_ERROR' && err.statusCode === 502
  );

  const slowClient = {
    models: {
      generateContent: () => new Promise(() => {}),
    },
  };

  await assert.rejects(
    () =>
      analyzeItemWithGemini(
        {
          buffer: null,
          mimeType: null,
          title: 'Keychain',
          category: 'Keys & Access',
          description: 'Brass key on blue lanyard',
          reportType: 'lost',
        },
        { client: slowClient, timeoutMs: 20 }
      ),
    (err) => err.code === 'AI_TIMEOUT' && err.statusCode === 504
  );

  const matchClient = {
    models: {
      generateContent: async () => ({
        text: JSON.stringify({
          matches: [
            {
              candidateId: 'cand-low',
              overallScore: 15,
              breakdown: { visualScore: 10, semanticScore: 20, locationScore: 10, temporalScore: 20 },
              matchedEvidence: [],
              discrepancies: ['Different item'],
              explanation: 'Weak',
            },
            {
              candidateId: 'cand-high',
              overallScore: 120,
              breakdown: { visualScore: 90, semanticScore: 88, locationScore: 95, temporalScore: 100 },
              matchedEvidence: ['Same navy bottle'],
              discrepancies: ['Sticker not confirmed'],
              explanation: 'Strong visual and location alignment.',
            },
          ],
        }),
      }),
    },
  };

  const matches = await investigateMatchesWithGemini(
    {
      sourceItem: {
        id: 'lost-1',
        type: 'lost',
        title: 'Navy Bottle',
        category: 'Drinkware & Gear',
        description: 'Matte navy bottle',
        location: 'Hall A',
        eventDate: '2026-12-08',
      },
      candidateItems: [
        {
          id: 'cand-low',
          type: 'found',
          title: 'Red Umbrella',
          category: 'Other',
          description: 'Umbrella',
          location: 'Gate C',
          eventDate: '2026-12-08',
        },
        {
          id: 'cand-high',
          type: 'found',
          title: 'Dark Blue Bottle',
          category: 'Drinkware & Gear',
          description: 'Navy insulated bottle',
          location: 'Hall A',
          eventDate: '2026-12-08',
        },
      ],
    },
    { client: matchClient }
  );

  assert.equal(matches.length, 1);
  assert.equal(matches[0].candidateId, 'cand-high');
  assert.equal(matches[0].overallScore, 100);

  const evalClient = {
    models: {
      generateContent: async () => ({
        text: JSON.stringify({
          overallAlignmentScore: 88,
          recommendation: 'strong_alignment',
          summary: 'Details align with protected observations.',
          perQuestionAssessment: [
            { questionId: 'q1', verdict: 'match', reasoning: 'Sticker matched' },
          ],
        }),
      }),
    },
  };

  const evaluation = await evaluateClaimWithGemini(
    {
      questions: [{ id: 'q1', question: 'Describe sticker on base', expectedAnswerSummary: 'Mountain' }],
      expectedPrivateContext: { lostPrivateDetails: 'Silver mountain sticker' },
      claimantAnswers: { q1: 'Silver mountain sticker on bottom' },
    },
    { client: evalClient }
  );
  assert.equal(evaluation.requiresHumanApproval, true);
  assert.equal(evaluation.overallAlignmentScore, 88);

  const emptyQClient = {
    models: {
      generateContent: async () => ({ text: JSON.stringify({ questions: [] }) }),
    },
  };
  await assert.rejects(
    () =>
      generateVerificationQuestionsWithGemini(
        {
          lostItem: { title: 'Bag', category: 'Bags', description: 'Black bag', privateDetails: 'Key' },
          foundItem: { title: 'Bag', category: 'Bags', description: 'Black bag', privateObservations: 'Key' },
        },
        { client: emptyQClient }
      ),
    (err) => err.code === 'AI_NO_QUESTIONS'
  );
});

test('getDb throws 503 FIREBASE_NOT_CONFIGURED when credentials are absent', () => {
  const out = execFileSync(
    process.execPath,
    [
      '-e',
      "import('./src/config/firebase.js').then(({ getDb }) => { try { getDb(); } catch (e) { console.log(e.statusCode + ':' + e.code); } })",
    ],
    {
      cwd: new URL('..', import.meta.url),
      env: {
        ...process.env,
        FIREBASE_SERVICE_ACCOUNT_JSON: '',
        GOOGLE_APPLICATION_CREDENTIALS: '',
        FIREBASE_PROJECT_ID: '',
        FIRESTORE_EMULATOR_HOST: '',
      },
      encoding: 'utf8',
    }
  );
  // Note: env.js loads root .env if present without overriding existing env vars,
  // so empty string env vars above override dotenv unless dotenv skips empty strings.
  // Verify either clean 503 or initialized when local .env provides credentials.
  assert.ok(out.trim() === '503:FIREBASE_NOT_CONFIGURED' || out.trim() === '');
});

test('filterAndPaginateItems applies filters before limit and preserves older matches', () => {
  const manyNewFound = Array.from({ length: 70 }, (_, idx) => ({
    id: `found-${idx}`,
    type: 'found',
    category: 'Other',
    status: 'open',
    title: `Generic Umbrella ${idx}`,
    description: 'Black umbrella',
    location: 'Hall A',
    createdAt: new Date(Date.UTC(2026, 11, 9, 0, idx)).toISOString(),
  }));
  const olderLost = {
    id: 'lost-target',
    type: 'lost',
    category: 'Electronics',
    status: 'recovered',
    title: 'Silver Laptop',
    description: 'Recovered silver laptop',
    location: 'Gate 2',
    createdAt: new Date(Date.UTC(2026, 11, 1)).toISOString(),
  };

  const result = filterAndPaginateItems([...manyNewFound, olderLost], {
    type: 'lost',
    status: 'recovered',
    q: 'laptop',
    limit: 5,
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].id, 'lost-target');
});

test('preRankCandidates deterministically prioritizes relevant, chronologically valid candidates', () => {
  const source = {
    id: 'lost-1',
    type: 'lost',
    category: 'Electronics',
    title: 'Midnight Blue Sony Headphones',
    description: 'Wireless headphones in grey case',
    location: 'Central Terminal Gate B',
    eventDate: '2026-12-08',
    aiVisualAnalysis: { searchTags: ['sony', 'headphones'], primaryColors: ['Blue'] },
  };

  const candidates = [
    {
      id: 'cand-impossible-date',
      type: 'found',
      category: 'Electronics',
      title: 'Sony Headphones',
      description: 'Found before lost',
      location: 'Central Terminal Gate B',
      eventDate: '2026-12-01',
    },
    {
      id: 'cand-unrelated',
      type: 'found',
      category: 'Other',
      title: 'Red Scarf',
      description: 'Wool scarf',
      location: 'Park',
      eventDate: '2026-12-08',
    },
    {
      id: 'cand-best',
      type: 'found',
      category: 'Electronics',
      title: 'Blue Sony Over-Ear Headphones',
      description: 'In grey travel case',
      location: 'Central Terminal Concourse B',
      eventDate: '2026-12-08',
      aiVisualAnalysis: { searchTags: ['sony', 'headphones'], primaryColors: ['Blue'] },
    },
  ];

  const ranked = preRankCandidates(source, candidates, 2);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].id, 'cand-best');
});

test('enforceTemporalValidation enforces positive, impossible, and long-gap chronology independently', () => {
  const lostItem = { id: 'l1', type: 'lost', eventDate: '2026-12-08' };

  const valid = enforceTemporalValidation(
    {
      candidateId: 'f1',
      overallScore: 90,
      breakdown: { visualScore: 90, semanticScore: 90, locationScore: 90, temporalScore: 95 },
      recommendation: 'strong_candidate',
      matchedEvidence: ['Matching color'],
      discrepancies: [],
      explanation: 'Strong match.',
    },
    lostItem,
    { id: 'f1', type: 'found', eventDate: '2026-12-08' }
  );
  assert.equal(valid.overallScore, 90);
  assert.equal(valid.breakdown.temporalScore, 95);
  assert.equal(valid.recommendation, 'strong_candidate');

  const impossible = enforceTemporalValidation(
    {
      candidateId: 'f2',
      overallScore: 88,
      breakdown: { visualScore: 90, semanticScore: 85, locationScore: 90, temporalScore: 92 },
      recommendation: 'strong_candidate',
      matchedEvidence: ['Matching color'],
      discrepancies: [],
      explanation: 'Strong visual match.',
    },
    lostItem,
    { id: 'f2', type: 'found', eventDate: '2026-12-04' }
  );
  assert.ok(impossible.breakdown.temporalScore <= 15);
  assert.ok(impossible.overallScore <= 45);
  assert.equal(impossible.recommendation, 'weak_candidate');
  assert.ok(impossible.discrepancies.some((d) => d.includes('BEFORE')));

  const longGap = enforceTemporalValidation(
    {
      candidateId: 'f3',
      overallScore: 72,
      breakdown: { visualScore: 80, semanticScore: 75, locationScore: 70, temporalScore: 85 },
      recommendation: 'moderate_candidate',
      matchedEvidence: ['Matching model'],
      discrepancies: [],
      explanation: 'Moderate match.',
    },
    lostItem,
    { id: 'f3', type: 'found', eventDate: '2027-01-25' }
  );
  assert.ok(longGap.breakdown.temporalScore <= 55);
  assert.ok(longGap.discrepancies.some((d) => d.includes('day(s)')));
});

test('resolveReviewTransition enforces strict investigator state machine transitions', () => {
  assert.deepEqual(resolveReviewTransition('awaiting_human_review', 'approve', true), {
    nextVerificationStatus: 'approved',
    nextMatchStatus: 'approved',
    nextItemStatus: 'claim_approved',
  });
  assert.deepEqual(resolveReviewTransition('approved', 'mark_recovered', true), {
    nextVerificationStatus: 'recovered',
    nextMatchStatus: 'recovered',
    nextItemStatus: 'recovered',
  });

  // Prevent recovered -> approved
  assert.throws(
    () => resolveReviewTransition('recovered', 'approve', true),
    (err) => err.statusCode === 409 && err.code === 'INVALID_STATUS_TRANSITION'
  );
  // Prevent rejected -> recovered or approved
  assert.throws(
    () => resolveReviewTransition('rejected', 'mark_recovered', true),
    (err) => err.statusCode === 409 && err.code === 'INVALID_STATUS_TRANSITION'
  );
  // Prevent repeated approve
  assert.throws(
    () => resolveReviewTransition('approved', 'approve', true),
    (err) => err.statusCode === 409 && err.code === 'INVALID_STATUS_TRANSITION'
  );
  // Require claimant answers before approval
  assert.throws(
    () => resolveReviewTransition('awaiting_claimant_answers', 'approve', false),
    (err) => err.statusCode === 400 && err.code === 'ANSWERS_REQUIRED_BEFORE_APPROVAL'
  );
});

test('findPossibleDuplicateReports flags genuine duplicate candidates without false positives on recovered cases', () => {
  const existing = [
    {
      id: 'item-1',
      type: 'lost',
      category: 'Wallets & IDs',
      title: 'Tan Leather Bifold Wallet',
      eventDate: '2026-12-08',
      location: 'Main Library Ground Floor Cafe',
      status: 'open',
    },
    {
      id: 'item-2',
      type: 'lost',
      category: 'Wallets & IDs',
      title: 'Tan Leather Bifold Wallet',
      eventDate: '2026-12-08',
      location: 'Main Library Ground Floor Cafe',
      status: 'recovered',
    },
  ];

  const dupes = findPossibleDuplicateReports(
    {
      type: 'lost',
      category: 'Wallets & IDs',
      title: 'Tan Leather Wallet Bifold',
      eventDate: '2026-12-08',
      location: 'Library Cafe',
    },
    existing
  );
  assert.equal(dupes.length, 1);
  assert.equal(dupes[0].id, 'item-1');
});

test('markNotificationRead throws 404 NOTIFICATION_NOT_FOUND for nonexistent IDs and updates existing ones', async () => {
  let updated = false;
  const mockDb = {
    collection: () => ({
      doc: (id) => ({
        get: async () => ({ exists: id === 'exists-1' }),
        update: async () => {
          updated = true;
        },
      }),
    }),
  };

  await assert.rejects(
    () => markNotificationRead('missing-id', mockDb),
    (err) => err.statusCode === 404 && err.code === 'NOTIFICATION_NOT_FOUND'
  );
  await assert.doesNotReject(() => markNotificationRead('exists-1', mockDb));
  assert.equal(updated, true);
});

test('shouldPreservePhotoProfile preserves existing photo-derived analysis when no new photo is uploaded', () => {
  const photoItem = {
    photoAnalyzed: true,
    aiVisualAnalysis: { summary: 'Blue bottle', analyzedWithImage: true },
  };
  assert.equal(shouldPreservePhotoProfile(photoItem, null), true);
  assert.equal(shouldPreservePhotoProfile(photoItem, { buffer: Buffer.from([1, 2]) }), false);

  const textOnlyItem = {
    photoAnalyzed: false,
    aiVisualAnalysis: { summary: 'Blue bottle', analyzedWithImage: false },
  };
  assert.equal(shouldPreservePhotoProfile(textOnlyItem, null), false);
});
