import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

import {
  ITEM_CATEGORIES,
  MAX_IMAGE_SIZE_BYTES,
  validateImageFile,
} from '../src/utils/constants.js';
import { formatTimestamp, formatRelativeTime } from '../src/utils/formatters.js';
import { optimizeImageForUpload } from '../src/utils/imageOptimizer.js';

const require = createRequire(import.meta.url);

test('validateImageFile enforces allowed MIME types and exact 4 MB ceiling', () => {
  assert.equal(ITEM_CATEGORIES.length, 9);
  assert.equal(MAX_IMAGE_SIZE_BYTES, 4 * 1024 * 1024);

  assert.equal(validateImageFile(null).ok, false);
  assert.equal(validateImageFile({ type: 'image/gif', size: 1000 }).ok, false);
  assert.equal(validateImageFile({ type: 'image/png', size: MAX_IMAGE_SIZE_BYTES }).ok, true);
  assert.equal(validateImageFile({ type: 'image/jpeg', size: 120_000 }).ok, true);
  assert.equal(validateImageFile({ type: 'image/webp', size: 120_000 }).ok, true);
  assert.equal(
    validateImageFile({ type: 'image/png', size: MAX_IMAGE_SIZE_BYTES + 1 }).ok,
    false
  );
});

test('optimizeImageForUpload returns small or non-browser files untouched safely', async () => {
  const smallFile = { type: 'image/jpeg', size: 150_000, name: 'small.jpg' };
  const largeFile = { type: 'image/jpeg', size: 1_500_000, name: 'large.jpg' };
  assert.equal(await optimizeImageForUpload(smallFile), smallFile);
  assert.equal(await optimizeImageForUpload(largeFile), largeFile);
  assert.equal(await optimizeImageForUpload(null), null);
});

test('formatTimestamp and formatRelativeTime handle valid, missing, and invalid dates safely', () => {
  assert.equal(formatTimestamp(null), null);
  assert.equal(formatTimestamp('not-a-date'), 'not-a-date');
  assert.ok(typeof formatTimestamp('2026-12-09T10:00:00.000Z') === 'string');

  assert.equal(formatRelativeTime(null), 'Just now');
  assert.equal(formatRelativeTime('invalid'), 'Just now');
  assert.equal(formatRelativeTime(new Date().toISOString()), 'Just now');
  assert.equal(
    formatRelativeTime(new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()),
    '2h ago'
  );
});

test('API client constructs endpoints, forwards investigator header, handles timeouts and structured errors', async () => {
  globalThis.import_meta_env = undefined;
  const { api } = await import('../src/api/client.js');

  const originalFetch = globalThis.fetch;
  try {
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      if (url.includes('fail')) {
        return {
          ok: false,
          status: 403,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            error: { code: 'INVALID_INVESTIGATOR_PASSCODE', message: 'Passcode invalid' },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ items: [] }),
      };
    };

    await api.getItems({ type: 'lost', status: 'all', q: 'watch' });
    assert.equal(calls[0].url, '/api/items?type=lost&q=watch');
    assert.equal(calls[0].init.headers['Content-Type'], 'application/json');

    await api.dismissMatch('match-1', 'secret-code');
    assert.equal(calls[1].url, '/api/matches/match-1/dismiss');
    assert.equal(calls[1].init.headers['x-investigator-passcode'], 'secret-code');

    await assert.rejects(
      () => api.getReviewDossier('fail', 'wrong'),
      (err) => err.code === 'INVALID_INVESTIGATOR_PASSCODE' && err.status === 403
    );

    // Timeout abort simulation
    globalThis.fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          const abortErr = new Error('Aborted');
          abortErr.name = 'AbortError';
          reject(abortErr);
        });
      });

    // Verify AbortError maps cleanly (we trigger a quick abort via mocked immediate abort)
    globalThis.fetch = async () => {
      const abortErr = new Error('Aborted');
      abortErr.name = 'AbortError';
      throw abortErr;
    };
    await assert.rejects(
      () => api.getHealth(),
      (err) => err.code === 'REQUEST_TIMEOUT' && err.status === 408
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('FINDORA React views render cleanly in SSR with WCAG landmarks and zero provider/legacy leaks', async () => {
  const esbuild = await import('../node_modules/esbuild/lib/main.js');
  const tmpFile = path.join(os.tmpdir(), `findora-ssr-${Date.now()}.cjs`);

  try {
    await esbuild.build({
      stdin: {
        contents: `
          import React from 'react';
          import { renderToStaticMarkup } from 'react-dom/server';
          import App from './src/App.jsx';
          import { DashboardView } from './src/components/DashboardView.jsx';
          import { ReportItemView } from './src/components/ReportItemView.jsx';
          import { ItemsRegistryView } from './src/components/ItemsRegistryView.jsx';
          import { AiDetectiveView } from './src/components/AiDetectiveView.jsx';
          import { RecoveryManagementView } from './src/components/RecoveryManagementView.jsx';
          import { NotificationsView } from './src/components/NotificationsView.jsx';
          import { PasscodeModal } from './src/components/ui/PasscodeModal.jsx';
          import { ConfirmDialog } from './src/components/ui/ConfirmDialog.jsx';

          export function renderAll() {
            const sampleItems = [{
              id: 'item-1',
              type: 'lost',
              status: 'open',
              title: 'Blue Bottle',
              category: 'Drinkware & Gear',
              description: 'Matte bottle',
              location: 'Library',
              eventDate: '2026-12-08',
              photoAnalyzed: true,
              aiVisualAnalysis: { primaryColors: ['Blue'], searchTags: ['bottle'] }
            }];
            const sampleVerification = {
              id: 'ver-1',
              matchId: 'match-1',
              claimantName: 'Alex Claimant',
              status: 'awaiting_human_review',
              createdAt: '2026-12-09T10:00:00.000Z',
              answersSubmittedAt: '2026-12-09T10:05:00.000Z',
              reviewerName: 'Lead Investigator',
              reviewerNotes: 'Verified unique cable marker.',
              questions: [{ id: 'q1', question: 'What is taped around the USB-C cable?' }],
              aiEvaluation: {
                overallAlignmentScore: 92,
                recommendation: 'strong_alignment',
                summary: 'Claimant accurately described the yellow tape wrap.',
              },
            };
            return [
              renderToStaticMarkup(React.createElement(App)),
              renderToStaticMarkup(React.createElement(DashboardView, { stats: null, items: sampleItems, notifications: [], loading: false, onNavigate: () => {} })),
              renderToStaticMarkup(React.createElement(ReportItemView, { mode: 'lost', onNavigate: () => {} })),
              renderToStaticMarkup(React.createElement(ItemsRegistryView, { items: sampleItems, loading: false, onInvestigate: () => {}, onReanalyze: () => {}, onNavigate: () => {} })),
              renderToStaticMarkup(React.createElement(AiDetectiveView, { items: sampleItems, matches: [], loading: false, onInvestigateItem: () => {}, onInitiateVerification: () => {}, onDismissMatch: () => {} })),
              renderToStaticMarkup(React.createElement(RecoveryManagementView, { matches: [], verifications: [sampleVerification], loading: false, onInitiateVerification: () => {}, onRefresh: () => {}, onNavigate: () => {} })),
              renderToStaticMarkup(React.createElement(NotificationsView, { notifications: [], loading: false, onMarkRead: () => {}, onMarkAllRead: () => {}, onNavigate: () => {} })),
              renderToStaticMarkup(React.createElement(PasscodeModal, { open: true, onClose: () => {}, onSubmit: () => {} })),
              renderToStaticMarkup(React.createElement(ConfirmDialog, { open: true, title: 'Confirm', description: 'Confirm step', onConfirm: () => {}, onCancel: () => {} }))
            ].join('\\n');
          }
        `,
        resolveDir: path.resolve(import.meta.dirname, '..'),
        loader: 'jsx',
      },
      bundle: true,
      platform: 'node',
      format: 'cjs',
      outfile: tmpFile,
      define: { 'import.meta.env': '{}' },
    });

    const mod = require(tmpFile);
    const html = mod.renderAll();

    assert.match(html, /Skip to main content/);
    assert.match(html, /id="main-content"/);
    assert.match(html, /aria-label="Main navigation"/);
    assert.match(html, /role="dialog"/);
    assert.match(html, /FINDORA/);
    assert.match(html, /Claimant accurately described the yellow tape wrap/);
    assert.match(html, /Verified unique cable marker/);
    assert.equal(/TRACE AI|Gemini/i.test(html), false);
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});
