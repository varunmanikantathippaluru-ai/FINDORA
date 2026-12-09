import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.FIREBASE_SERVICE_ACCOUNT_JSON = '';
process.env.GOOGLE_APPLICATION_CREDENTIALS = '';
process.env.FIREBASE_PROJECT_ID = '';
process.env.FIRESTORE_EMULATOR_HOST = '';

const { setDbForTest, FieldValue } = await import('../src/config/firebase.js');
const { setGeminiClientForTest } = await import('../src/config/gemini.js');
const { default: app } = await import('../src/index.js');

function createMockFirestore() {
  const store = new Map();
  let autoId = 0;

  function resolveValue(v) {
    if (v === FieldValue.serverTimestamp()) {
      return new Date().toISOString();
    }
    return v;
  }

  function resolveObj(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = resolveValue(v);
    }
    return out;
  }

  function makeSnap(collectionName, id, data) {
    return {
      id,
      ref: makeDocRef(collectionName, id),
      exists: data !== undefined,
      data: () => (data ? { ...data } : undefined),
    };
  }

  function makeDocRef(collectionName, docId) {
    if (!store.has(collectionName)) store.set(collectionName, new Map());
    const col = store.get(collectionName);
    const id = docId || `doc_${++autoId}`;

    return {
      id,
      _col: collectionName,
      async get() {
        return makeSnap(collectionName, id, col.get(id));
      },
      async set(data, opts = {}) {
        const resolved = resolveObj(data);
        if (opts.merge && col.has(id)) {
          col.set(id, { ...col.get(id), ...resolved });
        } else {
          col.set(id, resolved);
        }
      },
      async update(data) {
        const current = col.get(id) || {};
        col.set(id, { ...current, ...resolveObj(data) });
      },
    };
  }

  function makeQuery(collectionName, filters = [], orderField = null, orderDir = 'asc', limitVal = null) {
    const col = store.get(collectionName) || new Map();

    const execute = () => {
      let rows = Array.from(col.entries()).map(([id, data]) => makeSnap(collectionName, id, data));
      for (const { field, op, val } of filters) {
        if (op === '==') {
          rows = rows.filter((s) => s.data()[field] === val);
        }
      }
      if (orderField) {
        rows.sort((a, b) => {
          const va = a.data()[orderField];
          const vb = b.data()[orderField];
          if (va === vb) return 0;
          const cmp = va > vb ? 1 : -1;
          return orderDir === 'desc' ? -cmp : cmp;
        });
      }
      if (typeof limitVal === 'number') {
        rows = rows.slice(0, limitVal);
      }
      return rows;
    };

    return {
      where(field, op, val) {
        return makeQuery(collectionName, [...filters, { field, op, val }], orderField, orderDir, limitVal);
      },
      orderBy(field, dir = 'asc') {
        return makeQuery(collectionName, filters, field, dir, limitVal);
      },
      limit(n) {
        return makeQuery(collectionName, filters, orderField, orderDir, n);
      },
      count() {
        return {
          async get() {
            const rows = execute();
            return { data: () => ({ count: rows.length }) };
          },
        };
      },
      async get() {
        const docs = execute();
        return { docs, empty: docs.length === 0, size: docs.length };
      },
    };
  }

  return {
    _store: store,
    collection(name) {
      return {
        doc: (id) => makeDocRef(name, id),
        where: (field, op, val) => makeQuery(name, [{ field, op, val }]),
        orderBy: (field, dir) => makeQuery(name, [], field, dir),
        limit: (n) => makeQuery(name, [], null, 'asc', n),
        count: () => makeQuery(name).count(),
      };
    },
    async getAll(...refs) {
      return Promise.all(refs.map((r) => r.get()));
    },
    batch() {
      const ops = [];
      return {
        set: (ref, data, opts) => ops.push(() => ref.set(data, opts)),
        update: (ref, data) => ops.push(() => ref.update(data)),
        commit: async () => {
          for (const op of ops) await op();
        },
      };
    },
  };
}

async function startServer() {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: async () => {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

const VALID_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52,
]);

test('End-to-end HTTP routes: reporting, duplicate detection, photo preservation, matching, verification state machine & auth', async () => {
  const mockDb = createMockFirestore();
  let shouldFailAi = false;

  const mockAi = {
    models: {
      generateContent: async ({ contents }) => {
        if (shouldFailAi) {
          throw new Error('Upstream Gemini quota error key=secret');
        }
        const promptText = contents?.[0]?.parts?.[0]?.text || '';
        if (promptText.includes('Forensic Visual Analyst')) {
          return {
            text: JSON.stringify({
              summary: 'Matte navy wireless headphones with hard grey case.',
              primaryColors: ['Navy', 'Grey'],
              brandOrModel: 'Sony WH-1000XM5',
              materialAndTexture: 'Matte plastic & woven nylon case',
              conditionAndWear: 'Light scuff near hinge',
              distinctiveFeatures: ['Hard travel case'],
              visibleText: [],
              searchTags: ['headphones', 'sony', 'navy', 'case'],
              evidenceConfidence: 'high',
            }),
          };
        }
        if (promptText.includes('CANDIDATE REPORTS')) {
          const candidatesSection = promptText.split('CANDIDATE REPORTS:')[1] || '';
          const foundIdMatch = candidatesSection.match(/"id":\s*"([^"]+)"[\s\S]*?"type":\s*"found"/);
          const candidateId = foundIdMatch ? foundIdMatch[1] : 'missing';
          return {
            text: JSON.stringify({
              matches: [
                {
                  candidateId,
                  overallScore: 86,
                  breakdown: {
                    visualScore: 88,
                    semanticScore: 85,
                    locationScore: 80,
                    temporalScore: 92,
                  },
                  recommendation: 'strong_candidate',
                  matchedEvidence: ['Navy Sony headphones in grey case', 'Terminal Concourse B'],
                  discrepancies: ['Exact hinge scratch unconfirmed'],
                  explanation:
                    'Strong alignment across visual traits, location, and date; verification still required.',
                },
              ],
            }),
          };
        }
        if (promptText.includes('Ownership Verification Specialist')) {
          return {
            text: JSON.stringify({
              questions: [
                {
                  id: 'q1',
                  question: 'What small item is tucked inside the inner mesh pouch?',
                  category: 'contents',
                },
                {
                  id: 'q2',
                  question: 'What color tape is wrapped around the charging cable?',
                  category: 'damage_detail',
                },
              ],
              rubricSummary: 'Yellow tape on USB-C cable and silver guitar pick.',
            }),
          };
        }
        return {
          text: JSON.stringify({
            overallAlignmentScore: 92,
            recommendation: 'strong_alignment',
            summary: 'Claimant named both hidden identifying details accurately.',
            perQuestionAssessment: [
              { questionId: 'q1', verdict: 'match', reasoning: 'Named silver guitar pick.' },
              { questionId: 'q2', verdict: 'match', reasoning: 'Named yellow tape wrap.' },
            ],
          }),
        };
      },
    },
  };

  const prevPass = process.env.INVESTIGATOR_PASSCODE;
  process.env.INVESTIGATOR_PASSCODE = 'secure-review-pass';
  setDbForTest(mockDb);
  setGeminiClientForTest(mockAi);
  const srv = await startServer();

  try {
    // 1. Create Lost item with PNG upload
    const lostForm = new FormData();
    lostForm.append('title', 'Sony WH-1000XM5 Headphones');
    lostForm.append('category', 'Electronics');
    lostForm.append('description', 'Left matte navy wireless headphones in grey case at Gate B12.');
    lostForm.append('eventDate', '2026-12-08');
    lostForm.append('location', 'Central Terminal Gate B12');
    lostForm.append('privateDetails', 'Yellow tape on USB-C cable and silver guitar pick inside pouch.');
    lostForm.append('reporterName', 'Alex Owner');
    lostForm.append('reporterContact', 'alex-private@example.test');
    lostForm.append('image', new Blob([VALID_PNG], { type: 'image/png' }), 'headphones.png');

    const lostRes = await fetch(`${srv.baseUrl}/api/items/lost`, {
      method: 'POST',
      body: lostForm,
    });
    assert.equal(lostRes.status, 201);
    const lostJson = await lostRes.json();
    assert.equal(lostJson.item.photoAnalyzed, true);
    assert.equal(lostJson.item.privateDetails, undefined);
    assert.equal(lostJson.item.reporterContact, undefined);
    assert.equal(lostJson.item.hasPrivateContext, true);

    // Ensure no image binary or base64 data stored in Firestore
    const storedLost = await mockDb.collection('items').doc(lostJson.item.id).get();
    const storedStr = JSON.stringify(storedLost.data());
    assert.equal(storedStr.includes('data:image'), false);

    // 2. Duplicate awareness + graceful AI failure handling
    shouldFailAi = true;
    const dupForm = new FormData();
    dupForm.append('title', 'Sony WH-1000XM5 Headphones');
    dupForm.append('category', 'Electronics');
    dupForm.append('description', 'Lost matte navy Sony headphones near Gate B12 lounge.');
    dupForm.append('eventDate', '2026-12-08');
    dupForm.append('location', 'Central Terminal Gate B12');
    dupForm.append('privateDetails', 'Yellow tape inside pouch');
    dupForm.append('reporterName', 'Alex Owner');
    dupForm.append('reporterContact', 'alex-private@example.test');

    const dupRes = await fetch(`${srv.baseUrl}/api/items/lost`, {
      method: 'POST',
      body: dupForm,
    });
    assert.equal(dupRes.status, 201);
    const dupJson = await dupRes.json();
    assert.ok(dupJson.possibleDuplicates.length >= 1);
    assert.equal(dupJson.item.aiAnalysisStatus, 'failed');
    assert.equal(dupJson.item.aiAnalysisError.toLowerCase().includes('gemini'), false);

    shouldFailAi = false;

    // 3. Re-analyze without new photo preserves photo-derived profile
    const preserveRes = await fetch(`${srv.baseUrl}/api/items/${lostJson.item.id}/analyze`, {
      method: 'POST',
    });
    assert.equal(preserveRes.status, 200);
    assert.equal((await preserveRes.json()).preservedPhotoProfile, true);

    // Unknown ID returns 404
    const missingAnalyze = await fetch(`${srv.baseUrl}/api/items/does-not-exist/analyze`, {
      method: 'POST',
    });
    assert.equal(missingAnalyze.status, 404);

    // 4. Create Found item & run AI Detective matching
    const foundForm = new FormData();
    foundForm.append('title', 'Navy Sony Headphones in Grey Case');
    foundForm.append('category', 'Electronics');
    foundForm.append('description', 'Found dark blue Sony noise-cancelling headphones under Gate B12 bench.');
    foundForm.append('eventDate', '2026-12-09');
    foundForm.append('location', 'Central Terminal Concourse B');
    foundForm.append('privateObservations', 'Inner mesh holds USB-C cable with yellow tape & metal guitar pick.');
    foundForm.append('reporterName', 'Desk Staff');
    foundForm.append('reporterContact', 'desk@example.test');

    const foundRes = await fetch(`${srv.baseUrl}/api/items/found`, {
      method: 'POST',
      body: foundForm,
    });
    assert.equal(foundRes.status, 201);
    const foundJson = await foundRes.json();

    const invRes = await fetch(`${srv.baseUrl}/api/matches/investigate/${lostJson.item.id}`, {
      method: 'POST',
    });
    assert.equal(invRes.status, 200);
    const invJson = await invRes.json();
    assert.equal(invJson.matches.length, 1);
    assert.equal(invJson.matches[0].overallScore, 86);
    const matchId = invJson.matches[0].id;

    // Filtered matches query must succeed without requiring a composite Firestore index
    const pendingMatchesRes = await fetch(`${srv.baseUrl}/api/matches?status=pending`);
    assert.equal(pendingMatchesRes.status, 200);
    assert.equal((await pendingMatchesRes.json()).matches.length, 1);

    // Invalid match status filter returns 400
    const badMatchesFilter = await fetch(`${srv.baseUrl}/api/matches?status=bogus`);
    assert.equal(badMatchesFilter.status, 400);

    // Malformed document IDs with slashes or invalid characters return 400 VALIDATION_ERROR (never 500)
    for (const badEndpoint of [
      '/api/items/bad%2Fid',
      '/api/verifications/bad%2Fid',
      '/api/matches/bad%2Fid/dismiss',
      '/api/notifications/bad%2Fid/read',
    ]) {
      const method = badEndpoint.includes('/dismiss') || badEndpoint.includes('/read') ? 'PATCH' : 'GET';
      const badRes = await fetch(`${srv.baseUrl}${badEndpoint}`, {
        method,
        headers: { 'x-investigator-passcode': 'secure-review-pass' },
      });
      assert.equal(badRes.status, 400);
      assert.equal((await badRes.json()).error.code, 'VALIDATION_ERROR');
    }

    // Filtered items query
    const filteredItemsRes = await fetch(
      `${srv.baseUrl}/api/items?type=lost&category=Electronics&q=Sony`
    );
    assert.equal(filteredItemsRes.status, 200);
    assert.equal((await filteredItemsRes.json()).items.length, 2);

    // Dismiss match auth check on second (duplicate) lost item match
    assert.equal(
      (await fetch(`${srv.baseUrl}/api/matches/nonexistent-match/dismiss`, { method: 'PATCH' }))
        .status,
      403
    );
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/matches/nonexistent-match/dismiss`, {
          method: 'PATCH',
          headers: { 'x-investigator-passcode': 'secure-review-pass' },
        })
      ).status,
      404
    );

    // 5. Initiate verification, test secret protection & incomplete answers
    const initRes = await fetch(`${srv.baseUrl}/api/verifications/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        matchId,
        claimantName: 'Alex Claimant',
        claimantContact: 'claimant-secret@example.test',
      }),
    });
    assert.equal(initRes.status, 201);
    const initJson = await initRes.json();
    const verId = initJson.verification.id;
    assert.equal(initJson.verification.claimantContact, undefined);
    assert.equal(initJson.verification.expectedPrivateContext, undefined);

    // Approve before answers -> 400 ANSWERS_REQUIRED_BEFORE_APPROVAL
    const earlyApprove = await fetch(`${srv.baseUrl}/api/verifications/${verId}/review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-investigator-passcode': 'secure-review-pass',
      },
      body: JSON.stringify({ decision: 'approve', reviewerName: 'Inspector' }),
    });
    assert.equal(earlyApprove.status, 400);
    assert.equal((await earlyApprove.json()).error.code, 'ANSWERS_REQUIRED_BEFORE_APPROVAL');

    // Incomplete answers -> 400 INCOMPLETE_ANSWERS
    const incompleteSubmit = await fetch(`${srv.baseUrl}/api/verifications/${verId}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: { q1: 'Silver guitar pick' } }),
    });
    assert.equal(incompleteSubmit.status, 400);
    assert.equal((await incompleteSubmit.json()).error.code, 'INCOMPLETE_ANSWERS');

    // Complete answers -> 200 awaiting_human_review
    const validSubmit = await fetch(`${srv.baseUrl}/api/verifications/${verId}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        answers: { q1: 'Silver guitar pick', q2: 'Yellow electrical tape' },
      }),
    });
    assert.equal(validSubmit.status, 200);
    const submittedJson = await validSubmit.json();
    assert.equal(submittedJson.verification.status, 'awaiting_human_review');
    assert.equal(submittedJson.verification.claimantAnswers, undefined);

    // Unauth dossier blocked 403; Authorized dossier returns protected info
    assert.equal((await fetch(`${srv.baseUrl}/api/verifications/${verId}/review-dossier`)).status, 403);
    const dossierRes = await fetch(`${srv.baseUrl}/api/verifications/${verId}/review-dossier`, {
      headers: { 'x-investigator-passcode': 'secure-review-pass' },
    });
    assert.equal(dossierRes.status, 200);
    assert.ok((await dossierRes.json()).dossier.expectedPrivateContext.lostPrivateDetails);

    // Approve -> Recover -> Reject (409 state machine enforcement)
    const approveRes = await fetch(`${srv.baseUrl}/api/verifications/${verId}/review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-investigator-passcode': 'secure-review-pass',
      },
      body: JSON.stringify({ decision: 'approve', reviewerName: 'Inspector' }),
    });
    assert.equal(approveRes.status, 200);
    assert.equal((await approveRes.json()).verification.status, 'approved');

    const recoverRes = await fetch(`${srv.baseUrl}/api/verifications/${verId}/review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-investigator-passcode': 'secure-review-pass',
      },
      body: JSON.stringify({ decision: 'mark_recovered', reviewerName: 'Inspector' }),
    });
    assert.equal(recoverRes.status, 200);
    assert.equal((await recoverRes.json()).verification.status, 'recovered');

    const invalidReopen = await fetch(`${srv.baseUrl}/api/verifications/${verId}/review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-investigator-passcode': 'secure-review-pass',
      },
      body: JSON.stringify({ decision: 'reject', reviewerName: 'Inspector' }),
    });
    assert.equal(invalidReopen.status, 409);

    // 6. Notifications & Dashboard stats verification
    const notifRes = await fetch(`${srv.baseUrl}/api/notifications`);
    assert.equal(notifRes.status, 200);
    const notifJson = await notifRes.json();
    assert.ok(notifJson.notifications.length >= 3);
    assert.ok(notifJson.unreadCount >= 3);

    const readOne = await fetch(
      `${srv.baseUrl}/api/notifications/${notifJson.notifications[0].id}/read`,
      { method: 'PATCH' }
    );
    assert.equal(readOne.status, 200);

    const readAll = await fetch(`${srv.baseUrl}/api/notifications/read-all`, {
      method: 'POST',
    });
    assert.equal(readAll.status, 200);

    const statsRes = await fetch(`${srv.baseUrl}/api/dashboard/stats`);
    assert.equal(statsRes.status, 200);
    const statsJson = await statsRes.json();
    assert.equal(statsJson.counts.totalLost, 2);
    assert.equal(statsJson.counts.totalFound, 1);
    assert.equal(statsJson.counts.recoveredItems, 1);

    // Verify recovered status propagated to both linked Lost & Found items
    const itemLostNow = await (await fetch(`${srv.baseUrl}/api/items/${lostJson.item.id}`)).json();
    const itemFoundNow = await (await fetch(`${srv.baseUrl}/api/items/${foundJson.item.id}`)).json();
    assert.equal(itemLostNow.item.status, 'recovered');
    assert.equal(itemFoundNow.item.status, 'recovered');

    // Cannot initiate verification on an already recovered or dismissed match
    const closedInitRes = await fetch(`${srv.baseUrl}/api/verifications/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        matchId: `${lostJson.item.id}_${foundJson.item.id}`,
        claimantName: 'Second Claimant',
        claimantContact: 'second@example.test',
      }),
    });
    assert.equal(closedInitRes.status, 409);
    assert.equal((await closedInitRes.json()).error.code, 'MATCH_NOT_ELIGIBLE');

    // Rejected verification cannot accept re-submitted claimant answers (409 CLAIM_CLOSED)
    const found2Form = new FormData();
    found2Form.append('title', 'Found Navy Headphones Case');
    found2Form.append('category', 'Electronics');
    found2Form.append('description', 'Found Sony headphones inside dark travel case at Gate B12.');
    found2Form.append('eventDate', '2026-12-09');
    found2Form.append('location', 'Central Terminal Gate B12');
    found2Form.append('privateObservations', 'Yellow tape on USB-C cable inside pocket.');
    found2Form.append('reporterName', 'Terminal Desk');
    found2Form.append('reporterContact', 'desk2@example.test');
    const found2Res = await fetch(`${srv.baseUrl}/api/items/found`, {
      method: 'POST',
      body: found2Form,
    });
    assert.equal(found2Res.status, 201);

    const lost2Id = dupJson.item.id;
    const inv2Res = await fetch(`${srv.baseUrl}/api/matches/investigate/${lost2Id}`, {
      method: 'POST',
    });
    assert.equal(inv2Res.status, 200);
    const inv2Json = await inv2Res.json();
    assert.equal(inv2Json.matches.length, 1);
    const match2Id = inv2Json.matches[0].id;

    // Create verification on match2, submit answers, then reject
    const ver2Init = await (
      await fetch(`${srv.baseUrl}/api/verifications/initiate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          matchId: match2Id,
          claimantName: 'Fake Claimant',
          claimantContact: 'fake@example.test',
        }),
      })
    ).json();
    const ver2Id = ver2Init.verification.id;
    assert.ok(ver2Init.verification.questions[0].question);

    await fetch(`${srv.baseUrl}/api/verifications/${ver2Id}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: { q1: 'wrong', q2: 'wrong' } }),
    });

    const rejectRes = await fetch(`${srv.baseUrl}/api/verifications/${ver2Id}/review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-investigator-passcode': 'secure-review-pass',
      },
      body: JSON.stringify({ decision: 'reject', reviewerName: 'Inspector' }),
    });
    assert.equal(rejectRes.status, 200);
    assert.equal((await rejectRes.json()).verification.status, 'rejected');

    // Resubmitting answers to rejected claim must fail 409 CLAIM_CLOSED
    const resubmitRejected = await fetch(`${srv.baseUrl}/api/verifications/${ver2Id}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: { q1: 'Silver guitar pick', q2: 'Yellow tape' } }),
    });
    assert.equal(resubmitRejected.status, 409);
    assert.equal((await resubmitRejected.json()).error.code, 'CLAIM_CLOSED');
  } finally {
    setDbForTest(null);
    setGeminiClientForTest(null);
    if (prevPass === undefined) delete process.env.INVESTIGATOR_PASSCODE;
    else process.env.INVESTIGATOR_PASSCODE = prevPass;
    await srv.close();
  }
});
