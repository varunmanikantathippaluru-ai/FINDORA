# FINDORA — Intelligent Lost & Found

> *Lost something? Let's find it.*

**Problem Statement:** Traditional Lost & Found desks rely on manual spreadsheets or brittle keyword searches. Valuable items go unmatched because finders and owners describe the same object differently, while public item listings either leak sensitive details or invite fraudulent claims.

**FINDORA** is a multimodal Lost & Found investigation platform built for **Google Cloud Run**, backed by **Firebase Firestore** and server-side multimodal AI. It extracts visual traits from temporary item photographs, pre-ranks and cross-examines lost and found reports across visual, semantic, location, and temporal signals, generates private ownership verification challenges from sealed clues, and enforces **mandatory human investigator approval** before recovery.

---

## Project Overview & Main Features

1. **Command Dashboard**: Real-time Firestore `.count()` aggregates (`Total Lost`, `Total Found`, `Potential Matches`, `Recovered Items`), recovery progress bar, recent reports, recent activity feed, and a concise 4-stage workflow overview.
2. **Lost & Found Intake with Sealed Private Vault**: Separates public appearance details from protected identifying characteristics (`privateDetails` / `privateObservations`) that are never returned in public or claimant API responses, with category validation (`ALLOWED_CATEGORIES`) and lightweight duplicate-report awareness.
3. **Ephemeral Visual Item Analysis**: Validates uploaded JPEG/PNG/WebP images in memory (max 5 MB + magic-byte signature verification), analyzes them directly with multimodal AI, stores only extracted text/color/tag metadata in Firestore, and **discards the temporary image buffer immediately**. Re-analyzing without a new photo preserves existing image-derived profiles.
4. **Items Registry**: Searchable and filterable registry using category icons, extracted color chips, search tags, and a reset-filters state—applied cleanly before result pagination without unindexed composite Firestore queries.
5. **AI Detective & Intelligent Match Engine**: Deterministically pre-ranks up to 100 opposite-type open candidates and evaluates the top shortlist across four transparent signals (`visualScore`, `semanticScore`, `locationScore`, `temporalScore`), enforcing independent chronology validation and clearly listing observed evidence and discrepancies.
6. **Private Ownership Verification & Smart Recovery**: Generates targeted verification questions from sealed details without leaking answers, collects claimant details and responses, and enforces strict state-machine transitions (`Pending Matches` → `Verification Pending` → `Approved Claims` → `Recovered Cases` / `Rejected`) with mandatory human sign-off.
7. **Investigation Alerts**: Persistent notifications with `404` validation, deduplication keys, and optimistic client-side read-state updates.

---

## Technology Stack

- **Frontend:** React 18, Vite 5, Tailwind CSS, Lucide Icons
- **Backend:** Node.js (ESM), Express 4, Multer (in-memory upload), Zod, Helmet, CORS, `express-rate-limit`
- **AI Integration (Backend Only):** `@google/genai` (configurable via `GEMINI_API_KEY` / `GEMINI_MODEL`)
- **Database:** Firebase Firestore (`firebase-admin`)
- **Deployment:** Docker (multi-stage non-root image) on Google Cloud Run

---

## System Architecture

```text
[FINDORA React + Vite UI] ──(HTTPS / REST + Multipart)──▶ [Express API Server]
                                                              │
         ┌────────────────────────────────────────────────────┼──────────────────────┐
         ▼                                                    ▼                      ▼
[In-Memory Upload]                                   [Backend AI Engine]    [Firebase Firestore]
 1. Check MIME + 5MB + magic bytes                    1. Visual extraction   - items (no image binaries)
 2. Analyze buffer directly                           2. Pre-rank + 4-axis   - matches
 3. Discard buffer immediately in finally             3. Private questions   - verifications (sealed vault)
                                                      4. Advisory audit      - notifications
```

---

## Data Privacy, Verification & Security

- **Zero Persistent Image Storage**: Uploaded photographs are processed strictly in RAM (`multer.memoryStorage()`) and explicitly discarded (`discardUploadedFileBuffer`). No Firebase Storage bucket, external image CDN, binary blob, or base64 payload is saved in Firestore.
- **Sealed Private Details**: `privateDetails`, `privateObservations`, `reporterContact`, `claimantContact`, `claimantAnswers`, `reviewerNotes`, `expectedPrivateContext`, `rubricSummary`, and detailed AI audit reasoning are stripped from public and claimant endpoints (`server/src/utils/sanitize.js`).
- **Provider Abstraction**: Public `/api/health` exposes only generic `database` and `ai` service readiness (`connected`/`configured` or `unavailable`), without leaking model names, project IDs, or internal provider errors.
- **Firestore Client Lockdown**: All Firestore access occurs exclusively through the Express backend via `firebase-admin`. Deploy [`firestore.rules`](./firestore.rules) (`allow read, write: if false;`) to deny direct unauthenticated client access.
- **Mandatory Human Sign-Off**: `evaluateClaimWithGemini` always sets `requiresHumanApproval: true`. Only `POST /api/verifications/:id/review` (protected by constant-time `INVESTIGATOR_PASSCODE`) can approve claims or mark items recovered, and investigator endpoints fail closed (`503`) in production if `INVESTIGATOR_PASSCODE` is unset.

---

## Installation & Local Setup

1. **Prerequisites:** Node.js 20+, a Firebase project with **Firestore** enabled, and an AI API key (`GEMINI_API_KEY`).
2. **Install dependencies:**
   ```bash
   npm run install:all
   ```
3. **Configure environment variables:**
   Copy `.env.example` to `.env` in the project root (never commit `.env` or service-account JSON files):
   ```env
   PORT=8080
   NODE_ENV=development
   CLIENT_ORIGIN=http://localhost:5173
   GEMINI_API_KEY=your_gemini_api_key_here
   GEMINI_MODEL=gemini-3.5-flash-lite
   FIREBASE_PROJECT_ID=your-firebase-project-id
   GOOGLE_APPLICATION_CREDENTIALS=./your-firebase-service-account.json
   INVESTIGATOR_PASSCODE=choose-a-strong-passcode
   ```
   | Variable | Required | Description |
   | --- | --- | --- |
   | `GEMINI_API_KEY` | Yes | Backend AI API credential (never exposed to frontend) |
   | `GEMINI_MODEL` | No | Backend AI model ID (defaults to `gemini-3.5-flash-lite`) |
   | `FIREBASE_PROJECT_ID` | Yes* | GCP/Firebase project ID (*or inferred from service account JSON) |
   | `FIREBASE_SERVICE_ACCOUNT_JSON` | Yes* | Inline service-account JSON (*alternative to `GOOGLE_APPLICATION_CREDENTIALS` or Cloud Run ADC) |
   | `GOOGLE_APPLICATION_CREDENTIALS` | Yes* | Path to local service-account JSON |
   | `INVESTIGATOR_PASSCODE` | Prod Yes | Required in `production` to authorize human review & match dismissal (`x-investigator-passcode` header) |
   | `NODE_ENV` | Prod Yes | Set to `production` on Cloud Run (masks 500 messages, disables demo seeding, enforces investigator passcode) |
   | `CLIENT_ORIGIN` | No | Comma-separated allowed CORS origins (defaults to `http://localhost:5173`; same-origin Cloud Run requests are allowed automatically) |
   | `PORT` | No | Server listen port (defaults to `8080`) |
   | `ALLOW_DEMO_SEED` | No | Leave unset/`false` in production; only set `true` to permit `POST /api/items/demo-seed` |

4. **Run locally:**
   ```bash
   # Terminal 1 — Express API (:8080)
   npm run dev:server

   # Terminal 2 — Vite React UI (:5173)
   npm run dev:client
   ```
   Or build and serve both from Express:
   ```bash
   npm run build --prefix client
   npm start
   ```

---

## API Endpoint Overview

| Endpoint | Method | Access | Purpose |
| --- | --- | --- | --- |
| `/api/health` | `GET` | Public | Generic database, AI, and investigator-auth readiness |
| `/api/dashboard/stats` | `GET` | Public | Firestore `.count()` aggregates & recent activity |
| `/api/items` | `GET` | Public | Searchable, filtered sanitized lost & found reports |
| `/api/items/lost` | `POST` | Rate-limited | Submit lost report + optional temp photo + duplicate check |
| `/api/items/found` | `POST` | Rate-limited | Submit found report + optional temp photo + duplicate check |
| `/api/items/:id/analyze` | `POST` | Rate-limited | Re-run analysis (preserves photo profile unless new photo uploaded) |
| `/api/matches` | `GET` | Public | List candidate matches with 4-signal score breakdown |
| `/api/matches/investigate/:itemId` | `POST` | Rate-limited | Pre-rank candidates & run AI Detective matching |
| `/api/matches/:matchId/dismiss` | `PATCH` | Investigator | Dismiss candidate match |
| `/api/verifications` | `GET` | Public (sanitized) | List active verification cases (secrets stripped) |
| `/api/verifications/initiate` | `POST` | Rate-limited | Generate private questions for a match |
| `/api/verifications/:id/submit` | `POST` | Rate-limited | Submit claimant answers for advisory alignment audit |
| `/api/verifications/:id/review-dossier` | `GET` | Investigator | Protected moderator dossier with sealed evidence |
| `/api/verifications/:id/review` | `POST` | Investigator | Strict state-machine human approve / reject / recover |
| `/api/notifications` | `GET` | Public | List alerts (`PATCH /:id/read` returns `404` if missing, `POST /read-all`) |

---

## Testing

```bash
# Run automated backend unit & API tests
npm test --prefix server

# Build frontend production bundle
npm run build --prefix client
```

---

## Netlify Deployment (Recommended — Single Site)

FINDORA deploys as **one unified Netlify site** serving the Vite React frontend from CDN (`client/dist`) and wrapping the Express API via `serverless-http` in [netlify/functions/api.mjs](netlify/functions/api.mjs) behind `/api/*`.

### Netlify Build Settings (`netlify.toml`)
- **Base directory**: _(repository root)_
- **Build command**: `npm run netlify:build` (`npm install --prefix server --omit=dev && npm install --prefix client && npm run build --prefix client`)
- **Publish directory**: `client/dist`
- **Functions directory**: `netlify/functions` (`node_bundler = "esbuild"`)
- **API Redirect**: `/api/*` -> `/.netlify/functions/api/:splat` (`status = 200`, `force = true`)
- **SPA Fallback**: `/*` -> `/index.html` (`status = 200`)

### Required Netlify Environment Variables (Backend / Functions)
Configure these in **Netlify Site Configuration -> Environment variables** (mark secrets sensitive / function-scoped; **never** prefix with `VITE_`):
- `GEMINI_API_KEY`: Google Gemini API key (backend only)
- `GEMINI_MODEL`: `gemini-3.5-flash-lite`
- `FIREBASE_PROJECT_ID`: Firebase project ID
- `FIREBASE_SERVICE_ACCOUNT_JSON`: Minified single-line JSON string of your Firebase service account credentials (**never** upload `firebase-service-account.json` to GitHub/Netlify)
- `INVESTIGATOR_PASSCODE`: Strong investigator passcode (required in production — protected review/dismiss routes fail closed without it)
- `CLIENT_ORIGIN`: Your deployed Netlify site URL (e.g. `https://findora-app.netlify.app`)
- `NODE_ENV`: `production`

Frontend (optional):
- `VITE_API_BASE_URL`: `/api` (defaults to `/api` when omitted)

---

## Docker & Google Cloud Run Deployment

The multi-stage `Dockerfile` builds `client/dist`, installs server production dependencies, runs as non-root `USER node`, and binds `0.0.0.0:8080`. No local service-account JSON file is bundled or required in production: Cloud Run authenticates to Firestore automatically via Application Default Credentials (`K_SERVICE` + `FIREBASE_PROJECT_ID`) when its service account has the **Cloud Datastore User** (`roles/datastore.user`) role.

```bash
# 1. Create required secrets (one-time)
printf "YOUR_GEMINI_API_KEY" | gcloud secrets create GEMINI_API_KEY --data-file=-
printf "YOUR_STRONG_PASSCODE" | gcloud secrets create INVESTIGATOR_PASSCODE --data-file=-

# 2. Deploy to Cloud Run from source
gcloud run deploy findora \
  --source . \
  --region us-central1 \
  --allow-unauthenticated \
  --port 8080 \
  --set-env-vars "NODE_ENV=production,GEMINI_MODEL=gemini-3.5-flash-lite,FIREBASE_PROJECT_ID=YOUR_PROJECT_ID" \
  --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest,INVESTIGATOR_PASSCODE=INVESTIGATOR_PASSCODE:latest"
```

Local Docker test:
```bash
docker build -t findora .
docker run -p 8080:8080 --env-file .env findora
```

---

## Known Limitations

- **No End-User Login Accounts**: Public reporting and claimant submission do not require user accounts; investigator/moderator actions rely on the shared `INVESTIGATOR_PASSCODE` header.
- **No Persistent Photo Thumbnails**: Because images are intentionally discarded after visual feature extraction to eliminate external storage and binary retention, item cards display category icons, color chips, and extracted visual profiles rather than stored photographs.
- **Candidate Scan Cap**: AI Detective fetches up to 100 open opposite-type reports and pre-ranks the top 12 candidates for deep AI comparison to keep latency and token usage bounded.
- **Serverless Platform Limits (Netlify Functions)**: Upload size is capped at **4 MB** per image to remain safely below Netlify/Lambda's 6 MB invocation payload cap after multipart and base64 overhead. Synchronous Netlify Functions default to a **10-second** execution timeout (configurable up to 26s on Netlify); AI requests in serverless mode default to a **9-second** timeout (`AI_TIMEOUT_MS`) so reports degrade gracefully instead of hitting hard gateway timeouts. Rate limiting uses per-instance memory unless backed by an external store.
