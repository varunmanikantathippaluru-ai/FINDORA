import { Router } from 'express';
import { getFirebaseStatus } from '../config/firebase.js';
import { isGeminiConfigured } from '../config/gemini.js';

const router = Router();

router.get('/', (_req, res) => {
  const firebase = getFirebaseStatus();
  const aiConfigured = isGeminiConfigured();
  const passcodeConfigured = Boolean(process.env.INVESTIGATOR_PASSCODE?.trim());

  const databaseConnected = Boolean(firebase.configured);

  res.json({
    status: databaseConnected && aiConfigured ? 'ready' : 'degraded',
    service: 'findora-api',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
    services: {
      database: {
        configured: databaseConnected,
        status: databaseConnected ? 'connected' : 'unavailable',
      },
      ai: {
        configured: aiConfigured,
        status: aiConfigured ? 'configured' : 'unavailable',
      },
      investigatorAuth: {
        configured: passcodeConfigured,
      },
    },
  });
});

export default router;
