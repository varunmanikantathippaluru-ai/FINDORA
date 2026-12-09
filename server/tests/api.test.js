import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import rateLimit from 'express-rate-limit';

process.env.NODE_ENV = 'test';
process.env.FIREBASE_SERVICE_ACCOUNT_JSON = '';
process.env.GOOGLE_APPLICATION_CREDENTIALS = '';
process.env.FIREBASE_PROJECT_ID = '';
process.env.FIRESTORE_EMULATOR_HOST = '';

const { default: app } = await import('../src/index.js');

async function startTestServer(targetApp = app) {
  const server = targetApp.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const { port } = server.address();
  return {
    server,
    baseUrl: `http://127.0.0.1:${port}`,
    close: async () => {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

test('Express server serves /api/health, SPA root, favicon, and enforces validation & CORS', async () => {
  const srv = await startTestServer(app);
  const prevPass = process.env.INVESTIGATOR_PASSCODE;
  process.env.INVESTIGATOR_PASSCODE = 'audit-pass-999';

  try {
    // 1. Health endpoint must expose generic service status without disclosing model, provider, or project ID
    const healthResp = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(healthResp.status, 200);
    const healthJson = await healthResp.json();
    const healthRaw = JSON.stringify(healthJson).toLowerCase();
    assert.equal(healthJson.service, 'findora-api');
    assert.ok(['ready', 'degraded'].includes(healthJson.status));
    assert.ok(healthJson.services?.database?.status);
    assert.ok(healthJson.services?.ai?.status);
    assert.equal(healthRaw.includes('gemini'), false);
    assert.equal(healthRaw.includes('projectid'), false);
    assert.equal(healthRaw.includes('model'), false);

    // 2. Built Vite SPA root & favicon
    const rootResp = await fetch(`${srv.baseUrl}/`);
    assert.equal(rootResp.status, 200);
    assert.match(await rootResp.text(), /FINDORA/i);

    const favResp = await fetch(`${srv.baseUrl}/favicon.ico`);
    assert.equal(favResp.status, 200);

    // 3. Missing required fields on Lost & Found endpoints
    const invalidLost = await fetch(`${srv.baseUrl}/api/items/lost`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'A' }),
    });
    assert.equal(invalidLost.status, 400);
    assert.equal((await invalidLost.json()).error.code, 'VALIDATION_ERROR');

    const invalidFound = await fetch(`${srv.baseUrl}/api/items/found`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(invalidFound.status, 400);
    assert.equal((await invalidFound.json()).error.code, 'VALIDATION_ERROR');

    // Invalid category outside ALLOWED_CATEGORIES must return 400 VALIDATION_ERROR
    const invalidCatResp = await fetch(`${srv.baseUrl}/api/items/lost`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Silver Keychain',
        category: 'InvalidArbitraryCategory',
        description: 'Valid description over ten characters long',
        eventDate: '2026-12-08',
        location: 'Central Station',
        privateDetails: 'Brass tag 44',
        reporterName: 'Alex',
        reporterContact: 'alex@example.test',
      }),
    });
    assert.equal(invalidCatResp.status, 400);
    assert.equal((await invalidCatResp.json()).error.code, 'VALIDATION_ERROR');

    // 4. Invalid image MIME type rejected
    const badMimeForm = new FormData();
    badMimeForm.append('title', 'Test Item');
    badMimeForm.append('category', 'Electronics');
    badMimeForm.append('description', 'Valid length public description text');
    badMimeForm.append('eventDate', '2026-12-08');
    badMimeForm.append('location', 'Hall A');
    badMimeForm.append('privateDetails', 'Secret sticker inside');
    badMimeForm.append('reporterName', 'Test User');
    badMimeForm.append('reporterContact', 'test@example.test');
    badMimeForm.append('image', new Blob(['hello world'], { type: 'text/plain' }), 'evil.txt');

    const badMimeResp = await fetch(`${srv.baseUrl}/api/items/lost`, {
      method: 'POST',
      body: badMimeForm,
    });
    assert.equal(badMimeResp.status, 400);
    assert.equal((await badMimeResp.json()).error.code, 'INVALID_FILE_TYPE');

    // 5. Oversized image (> 4 MB) rejected cleanly
    const bigBuf = new Uint8Array(4 * 1024 * 1024 + 64);
    const bigForm = new FormData();
    bigForm.append('title', 'Oversized Upload');
    bigForm.append('category', 'Electronics');
    bigForm.append('description', 'Valid length public description text');
    bigForm.append('eventDate', '2026-12-08');
    bigForm.append('location', 'Hall A');
    bigForm.append('privateDetails', 'Secret sticker inside');
    bigForm.append('reporterName', 'Test User');
    bigForm.append('reporterContact', 'test@example.test');
    bigForm.append('image', new Blob([bigBuf], { type: 'image/png' }), 'huge.png');

    const bigResp = await fetch(`${srv.baseUrl}/api/items/lost`, {
      method: 'POST',
      body: bigForm,
    });
    assert.equal(bigResp.status, 400);
    assert.equal((await bigResp.json()).error.code, 'FILE_TOO_LARGE');

    // 6. Unauthorized recovery approval / match dismissal rejected with 403
    const unauthReview = await fetch(`${srv.baseUrl}/api/verifications/fake-id/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'approve', reviewerName: 'Attacker' }),
    });
    assert.equal(unauthReview.status, 403);
    assert.equal((await unauthReview.json()).error.code, 'INVALID_INVESTIGATOR_PASSCODE');

    const unauthDismiss = await fetch(`${srv.baseUrl}/api/matches/fake-match/dismiss`, {
      method: 'PATCH',
    });
    assert.equal(unauthDismiss.status, 403);

    // 7. Unknown API route & unauthorized CORS origin rejected
    const notFoundResp = await fetch(`${srv.baseUrl}/api/nonexistent`);
    assert.equal(notFoundResp.status, 404);

    const corsDenied = await fetch(`${srv.baseUrl}/api/health`, {
      headers: { Origin: 'https://evil-untrusted-origin.example' },
    });
    assert.equal(corsDenied.status, 403);

    // Nonexistent notification ID returns 404 (or 503 if Firebase unconfigured), never 500
    const notifMissing = await fetch(`${srv.baseUrl}/api/notifications/nonexistent-notif-id/read`, {
      method: 'PATCH',
    });
    assert.ok([404, 503].includes(notifMissing.status));
  } finally {
    if (prevPass === undefined) delete process.env.INVESTIGATOR_PASSCODE;
    else process.env.INVESTIGATOR_PASSCODE = prevPass;
    await srv.close();
  }
});

test('Rate limiter middleware enforces 429 threshold cleanly', async () => {
  const miniApp = express();
  miniApp.use(
    '/limited',
    rateLimit({
      windowMs: 60000,
      max: 2,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: { code: 'RATE_LIMITED', message: 'Too many requests' } },
    })
  );
  miniApp.get('/limited', (_req, res) => res.json({ ok: true }));

  const srv = await startTestServer(miniApp);
  try {
    assert.equal((await fetch(`${srv.baseUrl}/limited`)).status, 200);
    assert.equal((await fetch(`${srv.baseUrl}/limited`)).status, 200);
    const third = await fetch(`${srv.baseUrl}/limited`);
    assert.equal(third.status, 429);
    assert.equal((await third.json()).error.code, 'RATE_LIMITED');
  } finally {
    await srv.close();
  }
});

test('Netlify Functions adapter serves /api/health, normalizes function paths, enforces CORS, and handles base64 multipart uploads', async () => {
  const { handler } = await import('../../netlify/functions/api.mjs');

  const healthRes = await handler(
    {
      httpMethod: 'GET',
      path: '/.netlify/functions/api/health',
      headers: {
        host: 'findora-preview.netlify.app',
        'x-forwarded-host': 'findora-preview.netlify.app',
        origin: 'https://findora-preview.netlify.app',
      },
      queryStringParameters: {},
      body: null,
      isBase64Encoded: false,
    },
    {}
  );

  assert.equal(healthRes.statusCode, 200);
  const healthJson = JSON.parse(healthRes.body);
  assert.equal(healthJson.service, 'findora-api');
  assert.equal(healthRes.headers['access-control-allow-origin'], 'https://findora-preview.netlify.app');

  const blockedCorsRes = await handler(
    {
      httpMethod: 'GET',
      path: '/api/health',
      headers: {
        host: 'findora-preview.netlify.app',
        origin: 'https://untrusted-site.example',
      },
      queryStringParameters: {},
      body: null,
      isBase64Encoded: false,
    },
    {}
  );
  assert.equal(blockedCorsRes.statusCode, 403);

  // Build valid multipart/form-data request with minimal PNG magic bytes encoded as base64 Lambda event body
  const boundary = '----FindoraNetlifyBoundary12345';
  const pngHeader = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    0x49, 0x48, 0x44, 0x52,
  ]);
  const fields = [
    ['title', 'Black Wallet'],
    ['category', 'Wallets & IDs'],
    ['description', 'Slim leather wallet near reception lobby'],
    ['eventDate', '2026-12-08'],
    ['location', 'North Desk'],
    ['privateDetails', 'Transit card ending 4821'],
    ['reporterName', 'Maya'],
    ['reporterContact', 'maya@example.test'],
  ];
  const parts = fields.map(([name, val]) =>
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${val}\r\n`
    )
  );
  parts.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="wallet.png"\r\nContent-Type: image/png\r\n\r\n`
    ),
    pngHeader,
    Buffer.from(`\r\n--${boundary}--\r\n`)
  );
  const rawMultipart = Buffer.concat(parts);

  const uploadRes = await handler(
    {
      httpMethod: 'POST',
      path: '/.netlify/functions/api/items/lost',
      headers: {
        host: 'findora-preview.netlify.app',
        'content-type': `multipart/form-data; boundary=${boundary}`,
        'content-length': String(rawMultipart.length),
      },
      queryStringParameters: {},
      body: rawMultipart.toString('base64'),
      isBase64Encoded: true,
    },
    {}
  );

  // In offline test mode (no Firebase env), reaching FIREBASE_NOT_CONFIGURED (503) proves multipart + Multer + PNG magic-byte check passed before DB access
  assert.equal(uploadRes.statusCode, 503);
  assert.equal(JSON.parse(uploadRes.body).error.code, 'FIREBASE_NOT_CONFIGURED');
});
