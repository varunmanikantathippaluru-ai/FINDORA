import { Router } from 'express';
import { z } from 'zod';
import { getDb, FieldValue } from '../config/firebase.js';
import { isGeminiConfigured } from '../config/gemini.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { sanitizePublicItem, toIsoString } from '../utils/sanitize.js';
import { assertValidDocId } from '../utils/firestoreHelpers.js';
import {
  uploadSingleImage,
  validateImageBuffer,
  discardUploadedFileBuffer,
} from '../middleware/upload.js';
import { analyzeItemWithGemini } from '../services/aiDetectiveService.js';
import { createNotification } from '../services/notificationService.js';
import { invalidateDashboardStatsCache } from './dashboard.js';

const router = Router();
const COLLECTION = 'items';

export const ALLOWED_CATEGORIES = [
  'Electronics',
  'Bags & Luggage',
  'Wallets & IDs',
  'Keys & Access',
  'Jewelry & Watches',
  'Clothing & Accessories',
  'Drinkware & Gear',
  'Documents',
  'Other',
];

const baseItemSchema = z.object({
  title: z.string().trim().min(2, 'Item name must be at least 2 characters').max(120),
  category: z.enum(ALLOWED_CATEGORIES, {
    errorMap: () => ({ message: 'Please select a valid item category.' }),
  }),
  description: z
    .string()
    .trim()
    .min(10, 'Description must be at least 10 characters')
    .max(1500),
  eventDate: z
    .string()
    .trim()
    .refine((val) => !Number.isNaN(Date.parse(val)), 'Please enter a valid date'),
  location: z.string().trim().min(2, 'Location is required').max(200),
  reporterName: z.string().trim().min(2, 'Reporter name is required').max(80),
  reporterContact: z.string().trim().min(3, 'Contact info is required').max(120),
});

const lostItemSchema = baseItemSchema.extend({
  privateDetails: z
    .string()
    .trim()
    .min(5, 'Provide at least 5 characters of private identifying details for verification')
    .max(1500),
});

const foundItemSchema = baseItemSchema.extend({
  privateObservations: z
    .string()
    .trim()
    .min(5, 'Provide at least 5 characters of private observations for verification')
    .max(1500),
});

function serializeItemDoc(doc) {
  const data = doc.data();
  return {
    ...data,
    id: doc.id,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export function filterAndPaginateItems(rawItems, { type, category, status, q, limit } = {}) {
  const parsedLimit = Math.min(150, Math.max(1, Number(limit) || 60));
  let items = [...rawItems];

  items.sort((a, b) => {
    const tA = a.createdAt ? Date.parse(a.createdAt) : 0;
    const tB = b.createdAt ? Date.parse(b.createdAt) : 0;
    return tB - tA;
  });

  if (type && (type === 'lost' || type === 'found')) {
    items = items.filter((item) => item.type === type);
  }
  if (category && category !== 'all') {
    items = items.filter((item) => item.category === category);
  }
  if (status && status !== 'all') {
    items = items.filter((item) => item.status === status);
  }
  if (q && String(q).trim()) {
    const needle = String(q).trim().slice(0, 120).toLowerCase();
    items = items.filter((item) => {
      const haystack = [
        item.title,
        item.category,
        item.description,
        item.location,
        item.aiVisualAnalysis?.summary,
        ...(item.aiVisualAnalysis?.searchTags || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(needle);
    });
  }

  return items.slice(0, parsedLimit);
}

export function findPossibleDuplicateReports(candidate, existingItems) {
  if (!Array.isArray(existingItems) || existingItems.length === 0) return [];
  const norm = (s) =>
    String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const candTitle = norm(candidate.title);
  const candLoc = norm(candidate.location);
  const candDateMs = Date.parse(candidate.eventDate);

  const candTitleWords = new Set(candTitle.split(' ').filter((w) => w.length >= 3));
  const candLocWords = new Set(candLoc.split(' ').filter((w) => w.length >= 3));

  const matches = [];
  for (const item of existingItems) {
    if (item.status === 'recovered') continue;
    if (item.type !== candidate.type) continue;
    if (item.category !== candidate.category) continue;

    const itemTitle = norm(item.title);
    const itemLoc = norm(item.location);
    const itemDateMs = Date.parse(item.eventDate);

    const dateClose =
      !Number.isNaN(candDateMs) &&
      !Number.isNaN(itemDateMs) &&
      Math.abs(candDateMs - itemDateMs) <= 24 * 60 * 60 * 1000;

    if (!dateClose) continue;

    const titleWords = itemTitle.split(' ').filter((w) => w.length >= 3);
    const titleShared = titleWords.filter((w) => candTitleWords.has(w)).length;
    const titleMatch =
      candTitle === itemTitle ||
      (candTitleWords.size > 0 && titleShared / Math.max(candTitleWords.size, titleWords.length) >= 0.6);

    const locWords = itemLoc.split(' ').filter((w) => w.length >= 3);
    const locShared = locWords.filter((w) => candLocWords.has(w)).length;
    const locMatch = candLoc === itemLoc || locShared >= 1;

    if (titleMatch && locMatch) {
      matches.push({
        id: item.id,
        title: item.title,
        eventDate: item.eventDate,
        location: item.location,
        status: item.status,
      });
    }
  }

  return matches.slice(0, 3);
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const { type, category, status, q, limit } = req.query;

    let snap;
    if (type === 'lost' || type === 'found') {
      // Single-field equality filter avoids composite index requirement while preventing newer opposite-type docs from crowding out results
      snap = await db.collection(COLLECTION).where('type', '==', type).limit(200).get();
    } else if (status && status !== 'all') {
      snap = await db.collection(COLLECTION).where('status', '==', status).limit(200).get();
    } else {
      snap = await db.collection(COLLECTION).orderBy('createdAt', 'desc').limit(200).get();
    }

    const rawItems = snap.docs.map((doc) => sanitizePublicItem(serializeItemDoc(doc)));
    const items = filterAndPaginateItems(rawItems, { type, category, status, q, limit });

    res.json({ items });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const itemId = assertValidDocId(req.params.id, 'Item');
    const db = getDb();
    const doc = await db.collection(COLLECTION).doc(itemId).get();
    if (!doc.exists) {
      throw new AppError(404, 'ITEM_NOT_FOUND', 'Item report not found.');
    }
    res.json({ item: sanitizePublicItem(serializeItemDoc(doc)) });
  })
);

async function handleCreateReport(req, res, reportType) {
  const schema = reportType === 'lost' ? lostItemSchema : foundItemSchema;
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid report input.', parsed.error.flatten());
  }

  const data = parsed.data;
  const db = getDb();
  const docRef = db.collection(COLLECTION).doc();
  const itemId = docRef.id;

  let aiVisualAnalysis = null;
  let aiAnalysisStatus = 'not_configured';
  let aiAnalysisError = null;
  let photoAnalyzed = false;

  try {
    if (req.file) {
      validateImageBuffer(req.file);
    }

    if (isGeminiConfigured()) {
      try {
        aiVisualAnalysis = await analyzeItemWithGemini({
          buffer: req.file?.buffer || null,
          mimeType: req.file?.mimetype || null,
          title: data.title,
          category: data.category,
          description: data.description,
          reportType,
        });
        aiAnalysisStatus = 'completed';
        photoAnalyzed = Boolean(req.file);
      } catch (err) {
        console.error('[FINDORA AI Visual Analysis Error]', {
          itemId,
          reportType,
          code: err?.code || 'AI_ERROR',
          message: err?.message || 'Unknown analysis error',
        });
        aiAnalysisStatus = 'failed';
        aiAnalysisError = 'Visual analysis could not be completed automatically.';
      }
    }
  } finally {
    // Discard temporary in-memory image buffer immediately after Gemini processing
    discardUploadedFileBuffer(req.file);
  }

  const record = {
    id: itemId,
    type: reportType,
    status: 'open',
    title: data.title,
    category: data.category,
    description: data.description,
    eventDate: data.eventDate,
    location: data.location,
    reporterName: data.reporterName,
    reporterContact: data.reporterContact,
    ...(reportType === 'lost'
      ? { privateDetails: data.privateDetails }
      : { privateObservations: data.privateObservations }),
    photoAnalyzed,
    aiVisualAnalysis,
    aiAnalysisStatus,
    aiAnalysisError,
    isDemo: false,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };

  const nowIso = new Date().toISOString();
  const [existingTypeSnap] = await Promise.all([
    db.collection(COLLECTION).where('type', '==', reportType).limit(50).get(),
    docRef.set(record),
  ]);

  const existingSameType = existingTypeSnap.docs.map((d) =>
    sanitizePublicItem(serializeItemDoc(d))
  );
  const possibleDuplicates = findPossibleDuplicateReports(
    {
      type: reportType,
      title: data.title,
      category: data.category,
      eventDate: data.eventDate,
      location: data.location,
    },
    existingSameType
  );

  await createNotification({
    type: 'case_activity',
    title: `New ${reportType === 'lost' ? 'Lost' : 'Found'} Report Filed`,
    message: `"${data.title}" (${data.category}) reported at ${data.location}.`,
    relatedItemId: itemId,
    severity: 'info',
  });
  invalidateDashboardStatsCache();

  res.status(201).json({
    item: sanitizePublicItem({
      ...record,
      createdAt: nowIso,
      updatedAt: nowIso,
    }),
    possibleDuplicates,
    duplicateWarning:
      possibleDuplicates.length > 0
        ? `Found ${possibleDuplicates.length} similar existing ${reportType} report(s) matching title, category, date, and location.`
        : null,
  });
}

router.post(
  '/lost',
  uploadSingleImage,
  asyncHandler(async (req, res) => {
    await handleCreateReport(req, res, 'lost');
  })
);

router.post(
  '/found',
  uploadSingleImage,
  asyncHandler(async (req, res) => {
    await handleCreateReport(req, res, 'found');
  })
);

export function shouldPreservePhotoProfile(item, uploadedFile) {
  if (!item || uploadedFile) return false;
  const hasPhotoDerivedProfile = Boolean(
    item.photoAnalyzed || item.aiVisualAnalysis?.analyzedWithImage
  );
  return Boolean(hasPhotoDerivedProfile && item.aiVisualAnalysis);
}

router.post(
  '/:id/analyze',
  uploadSingleImage,
  asyncHandler(async (req, res) => {
    let itemId;
    try {
      itemId = assertValidDocId(req.params.id, 'Item');
    } catch (err) {
      discardUploadedFileBuffer(req.file);
      throw err;
    }
    const db = getDb();
    const ref = db.collection(COLLECTION).doc(itemId);
    const doc = await ref.get();
    if (!doc.exists) {
      discardUploadedFileBuffer(req.file);
      throw new AppError(404, 'ITEM_NOT_FOUND', 'Item report not found.');
    }

    const item = doc.data();

    // Preserve existing image-derived AI visual analysis when no new photo is uploaded
    if (shouldPreservePhotoProfile(item, req.file)) {
      return res.json({
        item: sanitizePublicItem(serializeItemDoc(doc)),
        preservedPhotoProfile: true,
        message:
          'Existing photo-derived visual analysis preserved. Upload a temporary photograph to re-analyze visually.',
      });
    }

    let aiVisualAnalysis = null;

    try {
      if (req.file) {
        validateImageBuffer(req.file);
      }

      aiVisualAnalysis = await analyzeItemWithGemini({
        buffer: req.file?.buffer || null,
        mimeType: req.file?.mimetype || null,
        title: item.title,
        category: item.category,
        description: item.description,
        reportType: item.type,
      });
    } finally {
      discardUploadedFileBuffer(req.file);
    }

    const updatedPhotoAnalyzed = Boolean(item.photoAnalyzed || aiVisualAnalysis.analyzedWithImage);
    const updatedAtIso = new Date().toISOString();

    await ref.update({
      aiVisualAnalysis,
      photoAnalyzed: updatedPhotoAnalyzed,
      aiAnalysisStatus: 'completed',
      aiAnalysisError: null,
      updatedAt: FieldValue.serverTimestamp(),
    });
    invalidateDashboardStatsCache();

    res.json({
      item: sanitizePublicItem({
        ...item,
        id: doc.id,
        aiVisualAnalysis,
        photoAnalyzed: updatedPhotoAnalyzed,
        aiAnalysisStatus: 'completed',
        aiAnalysisError: null,
        createdAt: toIsoString(item.createdAt),
        updatedAt: updatedAtIso,
      }),
      preservedPhotoProfile: false,
    });
  })
);

/**
 * Explicit demo data seeder for hackathon evaluation only.
 * Every record is strictly flagged with isDemo: true.
 * Blocked in production unless ALLOW_DEMO_SEED=true is set.
 */
router.post(
  '/demo-seed',
  asyncHandler(async (_req, res) => {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
      throw new AppError(
        403,
        'DEMO_DISABLED_IN_PRODUCTION',
        'Demo seeding is disabled in production.'
      );
    }

    const db = getDb();
    const existingDemo = await db
      .collection(COLLECTION)
      .where('isDemo', '==', true)
      .limit(1)
      .get();

    if (!existingDemo.empty) {
      return res.json({
        seeded: false,
        message: 'Sample demo cases are already loaded.',
      });
    }

    const demoCases = [
      {
        type: 'lost',
        status: 'open',
        title: 'Sony WH-1000XM5 Wireless Headphones (Midnight Blue)',
        category: 'Electronics',
        description:
          'Left matte midnight blue over-ear headphones inside a dark grey hard-shell zip case near the main terminal seating area.',
        eventDate: '2026-12-07',
        location: 'Central Transit Terminal - Gate B12 Lounge',
        reporterName: 'Demo User (Alex M.)',
        reporterContact: 'demo-owner@example.test',
        privateDetails:
          'Inside the mesh pocket of the case there is a short braided USB-C cable with a yellow tape wrap and a small silver guitar pick. Right earcup has a faint 1cm scratch near the hinge.',
        aiVisualAnalysis: {
          summary:
            'Demo text-derived profile: Over-ear midnight blue wireless headphones stored in a dark grey zip case.',
          primaryColors: ['Midnight Blue', 'Dark Grey'],
          brandOrModel: 'Sony WH-1000XM5 (stated in report)',
          materialAndTexture: 'Matte synthetic leather and fabric hard-shell case',
          conditionAndWear: 'Not visible (no photo uploaded)',
          distinctiveFeatures: ['Hard-shell zip case'],
          visibleText: [],
          searchTags: ['headphones', 'sony', 'midnight blue', 'case', 'electronics'],
          evidenceConfidence: 'medium',
          analyzedAt: new Date().toISOString(),
          analyzedWithImage: false,
        },
        aiAnalysisStatus: 'completed',
        isDemo: true,
      },
      {
        type: 'found',
        status: 'open',
        title: 'Dark Blue Over-Ear Headphones in Grey Zip Case',
        category: 'Electronics',
        description:
          'Found a pair of dark blue Sony noise-cancelling headphones inside a grey hard travel case under bench #4 at Central Transit Terminal.',
        eventDate: '2026-12-07',
        location: 'Central Transit Terminal - Concourse B Seating',
        reporterName: 'Demo Finder (Station Desk)',
        reporterContact: 'demo-finder@example.test',
        privateObservations:
          'Inside the inner mesh pouch is a short braided cable marked with yellow electrical tape and a metallic guitar pick. Small scuff on the right earcup swivel.',
        aiVisualAnalysis: {
          summary:
            'Demo text-derived profile: Dark blue Sony over-ear headphones in a grey hard travel case.',
          primaryColors: ['Dark Blue', 'Grey'],
          brandOrModel: 'Sony (stated in report)',
          materialAndTexture: 'Matte finish headphones with rigid fabric travel case',
          conditionAndWear: 'Not visible (no photo uploaded)',
          distinctiveFeatures: ['Grey hard travel case'],
          visibleText: [],
          searchTags: ['headphones', 'sony', 'dark blue', 'travel case'],
          evidenceConfidence: 'medium',
          analyzedAt: new Date().toISOString(),
          analyzedWithImage: false,
        },
        aiAnalysisStatus: 'completed',
        isDemo: true,
      },
      {
        type: 'lost',
        status: 'open',
        title: 'Tan Leather Bifold Wallet',
        category: 'Wallets & IDs',
        description:
          'Slim tan leather bifold wallet dropped near the University Library coffee kiosk around 2 PM.',
        eventDate: '2026-12-06',
        location: 'Metro University Main Library - Ground Floor Cafe',
        reporterName: 'Demo User (Priya K.)',
        reporterContact: 'demo-priya@example.test',
        privateDetails:
          'Contains a metro transit pass ending in 4821, a folded library receipt from Dec 4, and initials "P.K." embossed inside the right flap.',
        aiVisualAnalysis: {
          summary: 'Demo text-derived profile: Slim tan leather bifold wallet.',
          primaryColors: ['Tan', 'Brown'],
          brandOrModel: 'Not stated',
          materialAndTexture: 'Leather',
          conditionAndWear: 'Not visible (no photo uploaded)',
          distinctiveFeatures: ['Bifold style'],
          visibleText: [],
          searchTags: ['wallet', 'leather', 'tan', 'bifold'],
          evidenceConfidence: 'low',
          analyzedAt: new Date().toISOString(),
          analyzedWithImage: false,
        },
        aiAnalysisStatus: 'completed',
        isDemo: true,
      },
    ];

    const batch = db.batch();
    const createdIds = [];
    for (const item of demoCases) {
      const ref = db.collection(COLLECTION).doc();
      createdIds.push(ref.id);
      batch.set(ref, {
        ...item,
        id: ref.id,
        photoAnalyzed: false,
        aiAnalysisError: null,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    await batch.commit();

    await createNotification({
      type: 'case_activity',
      title: '[DEMO DATA] Sample Cases Loaded',
      message:
        '3 explicitly labelled demo cases were loaded. Run AI Detective on the Sony headphones to test end-to-end matching & verification.',
      relatedItemId: createdIds[0],
      severity: 'info',
      isDemo: true,
    });
    invalidateDashboardStatsCache();

    res.status(201).json({
      seeded: true,
      count: createdIds.length,
      message: 'Explicitly labelled demo data loaded.',
    });
  })
);

export default router;
