import './config/env.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

import { isServerlessRuntime as checkServerlessRuntime } from './config/env.js';
import healthRouter from './routes/health.js';
import dashboardRouter from './routes/dashboard.js';
import itemsRouter from './routes/items.js';
import matchesRouter from './routes/matches.js';
import verificationsRouter from './routes/verifications.js';
import notificationsRouter from './routes/notifications.js';
import { AppError } from './utils/errors.js';

const resolvedFilename =
  typeof __filename !== 'undefined'
    ? __filename
    : import.meta?.url
      ? fileURLToPath(import.meta.url)
      : path.join(process.cwd(), 'server', 'src', 'index.js');
const resolvedDirname =
  typeof __dirname !== 'undefined' ? __dirname : path.dirname(resolvedFilename);

export const isServerlessRuntime = checkServerlessRuntime();

const app = express();
const PORT = Number(process.env.PORT) || 8080;

app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'", 'http://localhost:*', 'http://127.0.0.1:*'],
      },
    },
  })
);

const allowedOrigins = [
  ...(process.env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim()),
  process.env.URL?.trim(),
  process.env.DEPLOY_PRIME_URL?.trim(),
].filter(Boolean);

app.use(
  cors((req, callback) => {
    const origin = req.headers.origin;
    if (!origin) {
      return callback(null, { origin: false });
    }
    try {
      const originHost = new URL(origin).host;
      const requestHost = req.headers['x-forwarded-host'] || req.headers.host;
      if (originHost === requestHost || originHost === req.headers.host || allowedOrigins.includes(origin)) {
        return callback(null, { origin: true, credentials: true });
      }
    } catch {
      // Malformed origin header rejected below
    }
    return callback(new AppError(403, 'CORS_ORIGIN_DENIED', 'Origin not allowed by CORS policy.'));
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Guard against stalled sockets in standalone Node HTTP runtime (serverless mocks lack socket.setTimeout)
app.use((req, res, next) => {
  if (
    !isServerlessRuntime &&
    typeof req.socket?.setTimeout === 'function' &&
    typeof res.setTimeout === 'function'
  ) {
    req.setTimeout(35000);
    res.setTimeout(35000);
  }
  next();
});

function createLimiter(max, code, message) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false },
    keyGenerator: (req) =>
      req.ip ||
      req.headers['x-nf-client-connection-ip'] ||
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : null) ||
      'unknown',
    message: { error: { code, message } },
  });
}

const apiLimiter = createLimiter(
  300,
  'RATE_LIMITED',
  'Too many requests, please try again shortly.'
);
const aiLimiter = createLimiter(
  30,
  'AI_RATE_LIMITED',
  'AI investigation rate limit exceeded. Please wait before submitting more AI requests.'
);
const authReviewLimiter = createLimiter(
  25,
  'REVIEW_RATE_LIMITED',
  'Too many review or authorization requests. Please wait shortly.'
);

if (process.env.NODE_ENV !== 'test') {
  app.use('/api', apiLimiter);
  app.use('/api/items/lost', aiLimiter);
  app.use('/api/items/found', aiLimiter);
  app.use('/api/items/:id/analyze', aiLimiter);
  app.use('/api/items/demo-seed', aiLimiter);
  app.use('/api/matches/investigate', aiLimiter);
  app.use('/api/verifications/initiate', aiLimiter);
  app.use('/api/verifications/:id/submit', aiLimiter);
  app.use('/api/verifications/:id/review-dossier', authReviewLimiter);
  app.use('/api/verifications/:id/review', authReviewLimiter);
  app.use('/api/matches/:matchId/dismiss', authReviewLimiter);
}

app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  next();
});

app.use('/api/health', healthRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/items', itemsRouter);
app.use('/api/matches', matchesRouter);
app.use('/api/verifications', verificationsRouter);
app.use('/api/notifications', notificationsRouter);

// Serve built React frontend in standalone / Cloud Run single-service deployment (Netlify CDN serves client/dist directly)
const clientDistPath = path.resolve(resolvedDirname, '../../client/dist');
if (!isServerlessRuntime && fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.get('/favicon.ico', (_req, res) => {
    const svgIcon = path.join(clientDistPath, 'favicon.svg');
    if (fs.existsSync(svgIcon)) {
      return res.type('image/svg+xml').sendFile(svgIcon);
    }
    return res.status(204).end();
  });
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

// 404 for unknown API endpoints
app.use('/api/*', (_req, res) => {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'API endpoint not found.',
    },
  });
});

// Centralized Error Handler
app.use((err, _req, res, _next) => {
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({
      error: {
        code: 'FILE_TOO_LARGE',
        message: 'Image file size must not exceed 4 MB.',
      },
    });
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
  }

  console.error('[FINDORA Server Error]', err);
  const isProd = process.env.NODE_ENV === 'production';
  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: isProd
        ? 'An unexpected server error occurred.'
        : err?.message || 'An unexpected server error occurred.',
    },
  });
});

if (process.env.NODE_ENV !== 'test' && !isServerlessRuntime) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FINDORA server listening on http://0.0.0.0:${PORT}`);
  });
}

export default app;
