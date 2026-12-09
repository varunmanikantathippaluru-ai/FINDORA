import './env.js';
import fs from 'fs';
import admin from 'firebase-admin';
import { AppError } from '../utils/errors.js';

let initialized = false;
let initError = null;

function sanitizeProjectId(val) {
  const trimmed = val?.trim();
  if (
    !trimmed ||
    trimmed === 'your-firebase-project-id' ||
    trimmed === 'YOUR_FIREBASE_PROJECT_ID' ||
    trimmed === 'YOUR_PROJECT_ID'
  ) {
    return null;
  }
  return trimmed;
}

let configuredProjectId = sanitizeProjectId(process.env.FIREBASE_PROJECT_ID);

function initFirebase() {
  if (initialized || admin.apps.length > 0) {
    initialized = true;
    return;
  }

  try {
    const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    const gacPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
    const hasEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

    if (serviceAccountJson && serviceAccountJson.trim()) {
      const parsed = JSON.parse(serviceAccountJson);
      configuredProjectId = configuredProjectId || parsed.project_id || null;

      admin.initializeApp({
        credential: admin.credential.cert(parsed),
        projectId: configuredProjectId || undefined,
      });
      initialized = true;
      return;
    }

    if (gacPath && fs.existsSync(gacPath)) {
      const parsed = JSON.parse(fs.readFileSync(gacPath, 'utf8'));
      configuredProjectId = configuredProjectId || parsed.project_id || null;

      admin.initializeApp({
        credential: admin.credential.cert(parsed),
        projectId: configuredProjectId || undefined,
      });
      initialized = true;
      return;
    }

    if (gacPath || process.env.K_SERVICE || hasEmulator || configuredProjectId) {
      admin.initializeApp({
        credential: admin.credential.applicationDefault(),
        projectId: configuredProjectId || undefined,
      });
      initialized = true;
      return;
    }

    initError =
      'Firebase credentials not configured. Set FIREBASE_SERVICE_ACCOUNT_JSON, GOOGLE_APPLICATION_CREDENTIALS, or FIREBASE_PROJECT_ID (for Cloud Run ADC / Emulator).';
  } catch (err) {
    initError = `Firebase initialization failed: ${err.message}`;
  }
}

initFirebase();

let testDbOverride = null;

/**
 * Test-only Firestore stub injector. Ignored outside NODE_ENV === 'test'.
 */
export function setDbForTest(mockDb) {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('setDbForTest is restricted to NODE_ENV=test');
  }
  testDbOverride = mockDb || null;
}

export function getDb() {
  if (process.env.NODE_ENV === 'test' && testDbOverride) {
    return testDbOverride;
  }
  if (!initialized) {
    throw new AppError(
      503,
      'FIREBASE_NOT_CONFIGURED',
      initError || 'Firebase Firestore is not configured.'
    );
  }
  return admin.firestore();
}

export function getFirebaseStatus() {
  if (process.env.NODE_ENV === 'test' && testDbOverride) {
    return { configured: true, projectId: 'test-mock-project', emulator: false, error: null };
  }
  return {
    configured: initialized,
    projectId: configuredProjectId,
    emulator: Boolean(process.env.FIRESTORE_EMULATOR_HOST),
    error: initError,
  };
}

export const FieldValue = admin.firestore.FieldValue;
export const Timestamp = admin.firestore.Timestamp;
