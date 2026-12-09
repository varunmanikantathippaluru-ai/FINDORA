import './serverlessEnv.js';
import serverless from 'serverless-http';
import app from './index.js';

const FUNCTION_PREFIX = '/.netlify/functions/api';

function normalizeNetlifyPath(rawPath) {
  if (!rawPath || rawPath === '/') return '/';
  if (rawPath === FUNCTION_PREFIX || rawPath === `${FUNCTION_PREFIX}/`) {
    return '/api';
  }
  if (rawPath.startsWith(`${FUNCTION_PREFIX}/`)) {
    return `/api/${rawPath.slice(FUNCTION_PREFIX.length + 1)}`;
  }
  return rawPath;
}

const expressHandler = serverless(app);

/**
 * Netlify Functions v1 adapter for the FINDORA Express API.
 * Preserves all Express routes, CORS, Helmet, Multer memory uploads, and error handling.
 */
export async function handler(event, context) {
  if (context && typeof context === 'object') {
    context.callbackWaitsForEmptyEventLoop = false;
  }

  const normalizedEvent = {
    ...event,
    path: normalizeNetlifyPath(event?.path),
  };

  if (typeof normalizedEvent.rawUrl === 'string') {
    normalizedEvent.rawUrl = normalizedEvent.rawUrl.replace(
      `${FUNCTION_PREFIX}`,
      '/api'
    );
  }

  return expressHandler(normalizedEvent, context);
}
