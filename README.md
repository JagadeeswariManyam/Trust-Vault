# TrustVault — Secure Document Sharing System

TrustVault is a security-first, production-oriented confidential document-sharing platform built around strict **server-side authorization**, **immediate access revocation**, **private object storage streaming**, and an **append-only SHA-256 hash-chained audit trail**.

---

## Core Security Guarantees (Hard Gates)

- **G1 — Zero Unauthorized Access:** Newly uploaded files are private by default. Every view, download, metadata read, share, revoke, delete, and audit query runs through `authorizeDocumentAccess()` on the server. Guessed IDs, altered URLs, and direct API calls without an active share are refused (`401`/`403`/`404`).
- **G2 — Immediate Revocation:** Revoking a recipient updates `DocumentShare.status` to `'REVOKED'` in MongoDB immediately. Authorization is never cached, ETag conditional caching is disabled, and protected streams send `Cache-Control: no-store`. Subsequent requests using the same document ID or URL return HTTP `403` at once.
- **G3 — Permission Enforcement:** Granular `VIEW` vs `DOWNLOAD` permissions are enforced at separate backend endpoints (`/view` vs `/download`). `VIEW` users receive `HTTP 403 DOWNLOAD_FORBIDDEN` on `/download` and cannot upgrade their own permission. Non-previewable formats (`.docx`) return `HTTP 415 PREVIEW_UNSUPPORTED` on `/view` rather than falling back to a download bypass.
- **G4 — Owner-Only Control:** Only a document's owner (or an authorized `ADMIN` under explicit governance policy) can share, change permissions, revoke recipients, delete the document, or read its audit trail.
- **G5 — Tamper-Evident Audit Integrity:** Protected actions are committed atomically alongside sequential SHA-256 hash-chained `AuditLog` + `AuditHead` updates inside MongoDB ACID transactions (`eventHash = SHA256(previousHash + ":" + canonicalEvent)`). Update/delete API endpoints do not exist, Mongoose hooks forbid mutation, and `verifyAuditChain()` detects modified payloads, broken hash links, timestamp edits, or sequence gaps.

---

## Features

- **Authentication & Session Security:** Argon2id password hashing, `express-session` backed by MongoDB (`connect-mongo`), HTTP-only cookies, session ID regeneration on login/register (session fixation mitigation), session-bound CSRF synchronizer tokens (`X-CSRF-Token`), and per-IP rate limiting.
- **Private Storage & File Screening:** Extension, declared MIME, and binary magic-byte verification (PDF, PNG, JPG/JPEG, WEBP, TXT, CSV, MD, JSON, DOCX), SHA-256 checksum generation, random storage object keys, and direct backend streaming from a **private** Supabase Storage bucket with zero public or signed URLs.
- **Full Dashboard UI:** Landing page, Sign In/Register (React Hook Form + Zod), Overview with live metrics, My Documents (search, date filter, preview modal, delete confirmation), Shared With Me, Upload Document, Shared Access & Revocation, Read-Only Audit Trail, Profile, and Admin Governance Console.

---

## Technology Stack

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS, React Router, Axios, React Hook Form, Zod, Lucide React
- **Backend:** Node.js, Express, TypeScript, Mongoose, Zod, Argon2 (`argon2`), `express-session`, `connect-mongo`, Helmet, CORS, `express-rate-limit`, Multer
- **Database:** MongoDB Atlas (replica set required for multi-document ACID transactions)
- **Private Storage:** Supabase Storage (`@supabase/supabase-js` backend-only service role)
- **Testing:** Vitest, Supertest, `mongodb-memory-server` (WiredTiger replica set)

---

## Folder Structure

```text
TrustVault/
├── client/                  # React + Vite + TypeScript frontend (Vercel)
│   ├── src/
│   │   ├── components/      # BrandLogo, ProtectedRoute, ConfirmModal, DocumentPreviewModal
│   │   ├── context/         # AuthContext
│   │   ├── layouts/         # DashboardLayout
│   │   ├── pages/           # Landing, Login, Register, Overview, MyDocuments, SharedWithMe, Upload, SharedAccess, AuditTrail, Profile, AdminGovernance
│   │   ├── services/        # Axios CSRF client + vaultService
│   │   ├── types/           # TypeScript API contracts
│   │   └── utils/           # Formatting & badge helpers
│   ├── .env.example
│   ├── vercel.json
│   └── package.json
├── server/                  # Express + TypeScript REST API (Render)
│   ├── src/
│   │   ├── config/          # Zod env validation & Mongoose connection
│   │   ├── controllers/     # auth, user, document, share, audit, admin controllers
│   │   ├── middleware/      # auth, csrf, error, rateLimit, validation middleware
│   │   ├── models/          # User, Document, DocumentShare, AuditLog, AuditHead
│   │   ├── routes/          # Modular Express routers
│   │   ├── scripts/         # Out-of-band admin bootstrap CLI
│   │   ├── services/        # authorizationService, auditService, storageService
│   │   ├── tests/           # Vitest + Supertest integration security tests
│   │   ├── utils/           # errors, canonicalJson, fileValidation
│   │   ├── validators/      # Zod request schemas
│   │   ├── app.ts           # Express app factory
│   │   └── server.ts        # Production HTTP entrypoint
│   ├── .env.example
│   └── package.json
├── docs/
│   └── ARCHITECTURE.md
├── THREATS.md
├── PROMPTS.md
├── README.md
├── package.json
└── .gitignore
```

---

## Local Installation & Setup

### 1. Prerequisites
- Node.js 20+ (tested on Node v24.12.0)
- MongoDB Atlas cluster (M0 free tier or higher—supports replica-set transactions)
- Supabase project with a **private** Storage bucket

### 2. Install Dependencies
```bash
npm run install:all
```

### 3. Configure Environment Variables

Copy `server/.env.example` to `server/.env` and `client/.env.example` to `client/.env`:

#### Backend (`server/.env`)
| Variable | Description |
| :--- | :--- |
| `PORT` | Backend listening port (`5000`) |
| `NODE_ENV` | `development` \| `test` \| `production` |
| `MONGODB_URI` | MongoDB Atlas SRV URI with replica set support |
| `SESSION_SECRET` | Random 64+ hex characters for signing session cookies |
| `SESSION_MAX_AGE_MS` | Session TTL in milliseconds (default `86400000` = 24h) |
| `COOKIE_SAME_SITE` | `lax` for local HTTP; `none` for cross-origin HTTPS (`Vercel` -> `Render`) |
| `FRONTEND_URL` | Exact frontend origin without trailing slash (`http://localhost:5173`) |
| `CSRF_TOKEN_BYTES` | Byte length of session-bound CSRF tokens (`32`) |
| `SUPABASE_URL` | Supabase project URL (`https://<ref>.supabase.co`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Backend-only Supabase service role key (**never** expose to frontend) |
| `SUPABASE_BUCKET` | Private Supabase Storage bucket name (`trustvault-documents`) |
| `MAX_FILE_SIZE_MB` | Maximum upload size in MB (`10`) |
| `RATE_LIMIT_WINDOW_MS` | Rate-limit window in ms (`900000` = 15 min) |
| `RATE_LIMIT_MAX_REQUESTS` | General API limit per IP per window (`300`) |
| `AUTH_RATE_LIMIT_MAX_REQUESTS` | Auth endpoint limit per IP per window (`15`) |

#### Frontend (`client/.env`)
| Variable | Description |
| :--- | :--- |
| `VITE_API_URL` | Backend base origin without trailing slash (`http://localhost:5000` locally, or `https://your-api.onrender.com` in production) |

### 4. Supabase Private Bucket Setup
1. Open your Supabase Dashboard &rarr; **Storage** &rarr; **New bucket**.
2. Name it `trustvault-documents` (matching `SUPABASE_BUCKET`).
3. Ensure **Public bucket** is **OFF (unchecked)**.
4. Do not add anonymous/public RLS read policies—all file transfers go exclusively through the Express backend using `SUPABASE_SERVICE_ROLE_KEY`.

### 5. Provision Initial Admin Account (Out-of-Band Bootstrap)
TrustVault does not ship with hardcoded or default admin credentials. To provision an administrator once:
```bash
# Set ADMIN_BOOTSTRAP_NAME, ADMIN_BOOTSTRAP_EMAIL, ADMIN_BOOTSTRAP_PASSWORD in server/.env or shell
npm --prefix server run bootstrap:admin
```

---

## Running & Testing Commands

```bash
# Run backend dev server (port 5000)
npm run dev:server

# Run frontend Vite dev server (port 5173)
npm run dev:client

# Run automated security integration tests (G1-G5 + auth/CSRF/upload/rate-limit)
npm test

# Type-check both projects
npm run typecheck

# Lint both projects
npm run lint

# Build production bundles
npm run build
```

---

## REST API Documentation

### Authentication (`/api/auth`)
- `GET /api/auth/csrf-token` — Initializes session & returns `{ csrfToken }`
- `POST /api/auth/register` — Registers `USER` account (Argon2id + `REGISTER` audit + session regeneration)
- `POST /api/auth/login` — Authenticates credentials, regenerates session ID, rotates CSRF token, records `LOGIN`
- `POST /api/auth/logout` — Records `LOGOUT`, destroys MongoDB session, clears `tv.sid` cookie
- `GET /api/auth/me` — Returns current authenticated user + session CSRF token

### Users (`/api/users`)
- `GET /api/users/search?email=<prefix>` — Authenticated lookup of registered recipient accounts (minimum 3 characters, excludes self)

### Documents (`/api/documents`)
- `POST /api/documents/upload` — Multipart upload (`file`, optional `description`), magic-byte screening, private storage upload, atomic `UPLOAD` audit
- `GET /api/documents/owned` — Lists caller's owned documents with optional `?search=`, `?from=`, `?to=`
- `GET /api/documents/shared` — Lists documents actively shared with caller
- `GET /api/documents/:id` — Returns authorized metadata (refuses unauthorized with `403`)
- `GET /api/documents/:id/view` — Streams previewable formats inline (`Cache-Control: no-store`) + records `VIEW`
- `GET /api/documents/:id/download` — Streams attachment for `OWNER`/`ADMIN`/`DOWNLOAD` (`403` for `VIEW` recipients) + records `DOWNLOAD`
- `DELETE /api/documents/:id` — Owner/Admin soft-delete + revokes active shares + removes private storage object + records `DELETE`

### Sharing (`/api/shares`)
- `POST /api/shares` — Grants `VIEW` or `DOWNLOAD` permission to registered recipient + records `SHARE`
- `GET /api/shares/document/:documentId` — Lists active and revoked recipients (Owner/Admin only)
- `PATCH /api/shares/:shareId` — Updates active share permission + records `PERMISSION_CHANGE` (Owner/Admin only)
- `DELETE /api/shares/:shareId` — Immediately revokes share (`status: 'REVOKED'`) + records `REVOKE` (Owner/Admin only)

### Audit (`/api/audit`)
- `GET /api/audit/my-documents` — Scoped read-only audit trail for caller's owned documents & auth events (paginated, filterable)
- `GET /api/audit/document/:documentId` — Document-specific audit trail (Owner/Admin only)
- `GET /api/audit/verify` — Admin-only cryptographic SHA-256 chain verification report

### Admin (`/api/admin`) — `ADMIN` role required
- `GET /api/admin/users` — Lists all registered users (excluding password hashes)
- `GET /api/admin/documents` — Lists all vault documents and sharing counts (excluding `storageKey`)
- `GET /api/admin/audit` — Paginated global audit trail

---

## Production Deployment (Vercel + Render)

### Backend on Render
1. Create a **Web Service** connected to your private GitHub repository with **Root Directory** set to `server`.
2. **Build Command:** `npm install --include=dev && npm run build` (ensures TypeScript and `@types/*` are installed even when `NODE_ENV=production` is set in Render's environment).
3. **Start Command:** `npm start`
4. **Health Check Path:** `/api/health` (returns HTTP `200` when MongoDB is connected, or `503` if disconnected).
5. Set all `server/.env` variables in Render's Environment dashboard (never commit `.env`), specifically:
   - `NODE_ENV=production`
   - `COOKIE_SAME_SITE=none` (required for cross-origin cookie credentials between Vercel and Render HTTPS domains)
   - `FRONTEND_URL=https://your-app.vercel.app` (exact Vercel origin, no trailing slash)
   - `CORS_ORIGINS=https://your-alias.vercel.app` (optional comma-separated additional allowed origins)
6. Run `npm --prefix server run bootstrap:admin` once (using your production `MONGODB_URI` and `ADMIN_BOOTSTRAP_*` variables) to provision your initial admin account.

### Frontend on Vercel
1. Import the private repository into Vercel with **Root Directory** set to `client`.
2. **Framework Preset:** Vite (`npm run build`, output directory `dist`). `client/vercel.json` handles SPA client-side route rewrites.
3. Set environment variable `VITE_API_URL=https://your-backend.onrender.com` (exact Render URL, no trailing slash).
4. Redeploy Vercel if `VITE_API_URL` changes, and ensure Render's `FRONTEND_URL` matches the exact Vercel origin.

---

## Known Limitations

- **Client-Side Screen Capture:** `VIEW` mode strictly blocks `GET /api/documents/:id/download` with `HTTP 403` and sets `no-store` headers, but no web browser application can prevent a viewer from taking local screenshots once content is rendered on screen.
- **Database Administrator Scope:** Hash chaining detects tampering across `AuditLog` and `AuditHead` records, though a privileged actor with direct write access to the entire MongoDB database could rewrite the chain from genesis unless `AuditHead.lastEventHash` is periodically anchored externally (e.g., to WORM object storage).
- **Render Free-Tier Cold Starts:** Render free instances sleep after inactivity, causing a brief initial request wake-up delay (~30–50s) on first visit.
