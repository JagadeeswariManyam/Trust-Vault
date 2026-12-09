# TrustVault Prompt Engineering & Verification Log (`PROMPTS.md`)

This log documents key AI-assisted development iterations on TrustVault, highlighting defects, security gaps, or incomplete assumptions detected during review and testing, along with exact fixes verified against real commits.

> **Repository Commit Verification:** Run `git show <commit-hash>` locally to inspect any referenced commit. Once pushed to GitHub, each hash resolves at `https://github.com/<your-username>/<your-repo>/commit/<commit-hash>`.

---

### Entry 1 — Monorepo Setup, Vulnerable Package Screening, and Test Binary Containment
- **Date:** 2026-12-08
- **Prompt Given to AI:**
  > Initialize the TrustVault monorepo (`client/`, `server/`, `docs/`) with strict TypeScript configs, Mongoose schemas for `User`, `Document`, `DocumentShare`, `AuditLog`, and `AuditHead`, and Vitest + `mongodb-memory-server` test configuration.
- **What AI Generated:**
  Initial `server/package.json` with `multer@^1.4.5-lts.2` and `@types/express@^5.0.0`, plus a `DocumentShare` schema and `mongodb-memory-server` setup without a local `downloadDir` configuration.
- **What Was Incorrect, Incomplete, or Insecure:**
  1. `multer@1.4.5-lts.2` carries known CVEs patched in Multer 2.x (flagged during `npm install`).
  2. `@types/express@^5.0.0` mismatched Express `^4.21.2`, risking type discrepancies.
  3. Without `config.mongodbMemoryServer.downloadDir` in `server/package.json`, `mongodb-memory-server-core` traversed parent directories outside the workspace (`C:\Users\jagad\package.json`) and threw `EPERM`.
- **What I Changed / Verified:**
  1. Upgraded `multer` to `^2.0.1` and aligned `@types/express` to `^4.17.21`.
  2. Added `"config": { "mongodbMemoryServer": { "downloadDir": "./.cache/mongodb-binaries", "version": "7.0.24" } }` to `server/package.json` and ignored `*/.cache/` in `.gitignore`.
  3. Verified `npm --prefix server run typecheck` exited with code `0`.
- **Associated Git Commit:** [`175ad0b`](../../commit/175ad0b) (`chore: initialize TrustVault monorepo config, env templates, and Mongoose models`)

---

### Entry 2 — Session-Bound CSRF, Cross-Origin Cookie Policy, and Validation Typo
- **Date:** 2026-12-08
- **Prompt Given to AI:**
  > Implement Argon2id authentication, server-side MongoDB sessions with session fixation protection, cross-origin CSRF protection for Vercel + Render deployment, rate limiting, and Zod validation middleware.
- **What AI Generated:**
  Authentication controller with Argon2id, `req.session.regenerate()` on login/register, `csrfMiddleware.ts` validating `X-CSRF-Token` against `req.session.csrfToken`, and `validateMiddleware.ts`.
- **What Was Incorrect, Incomplete, or Insecure:**
  1. A naive double-submit cookie CSRF pattern fails when frontend (`vercel.app`) and backend (`onrender.com`) sit on different domains because `document.cookie` on Vercel cannot read backend cookies.
  2. `validateQuery` in `server/src/middleware/validateMiddleware.ts` had an underscored unused parameter `_res` while assigning `res.locals.validatedQuery`, failing `tsc --noEmit` (`TS2552`).
  3. `COOKIE_SAME_SITE=none` had to be restricted strictly to production HTTPS (`trust proxy = 1`) so local HTTP development uses `lax`.
- **What I Changed / Verified:**
  1. Used a session-bound synchronizer token stored inside MongoDB session data (`req.session.csrfToken`), rotated after `req.session.regenerate()` on login/register and delivered over CORS-allowlisted JSON (`GET /api/auth/csrf-token`), verified with `crypto.timingSafeEqual`.
  2. Fixed `validateQuery` parameter naming (`res: Response`), verified `tsc --noEmit`, and confirmed CSRF, session ID regeneration, and rate limiting (`429`) via integration tests.
- **Associated Git Commit:** [`3961be6`](../../commit/3961be6) (`feat(server): implement Argon2id auth, MongoDB sessions, CSRF tokens, and admin bootstrap`)

---

### Entry 3 — Server-Side Authorization & Preventing `/view` Download Bypasses
- **Date:** 2026-12-08
- **Prompt Given to AI:**
  > Build `authorizeDocumentAccess()` and `documentController.ts` so files are uploaded to private Supabase Storage under random keys, streamed only through backend endpoints, and enforce `VIEW` vs `DOWNLOAD` permissions.
- **What AI Generated:**
  Centralized `authorizeDocumentAccess()` and separate `/api/documents/:id/view` and `/api/documents/:id/download` handlers using `StorageProvider`.
- **What Was Incorrect, Incomplete, or Insecure:**
  1. Initial handling of non-previewable formats (such as `.docx`) risked falling back to serving file bytes on `/view` or omitting `ETag` suppression, which could allow either a `VIEW`-to-download bypass on `/view` or browser `304` response caching after revocation.
  2. Initial `viewDocument` needed explicit `X-Content-Type-Options: nosniff`, `Cache-Control: no-store, no-cache, must-revalidate, private`, and `415 PREVIEW_UNSUPPORTED` when a format cannot safely render inline.
- **What I Changed / Verified:**
  1. Enforced strict magic-byte/content validation (`validateUploadedFile`) rejecting `.exe` (`MZ`), `.html`, `.svg`, and spoofed MIME uploads (`415`).
  2. Blocked non-previewable `.docx` on `/view` with `415 PREVIEW_UNSUPPORTED` (after checking authorization first so unauthorized users still receive `403`).
  3. Disabled Express ETags (`app.set('etag', false)`) and added `no-store` cache headers on both `/view` and `/download`.
  4. Verified G1 and G3 integration tests in `accessControl.test.ts` pass.
- **Associated Git Commit:** [`30050b3`](../../commit/30050b3) (`feat(server): add centralized document authorization and private storage proxy streaming`)

---

### Entry 4 — Immediate Revocation, Share History Indexing, and Atomic Audit Chain Integrity
- **Date:** 2026-12-08
- **Prompt Given to AI:**
  > Implement document sharing, permission updates, immediate revocation, and a tamper-evident SHA-256 hash-chained audit trail (`AuditLog` + `AuditHead`) using MongoDB transactions.
- **What AI Generated:**
  `DocumentShare` unique constraints, `runAuditTransaction()` wrapping protected mutations with `appendAuditEventInSession()`, and `verifyAuditChain()`.
- **What Was Incorrect, Incomplete, or Insecure:**
  1. A naive unique index on `{ documentId, recipientId }` on `DocumentShare` would prevent an owner from ever re-sharing a document with a user whose prior share was marked `REVOKED`, or force overwriting the historical revocation timestamp.
  2. If `AuditLog` append ran outside the same MongoDB transaction as `Document.create`, `DocumentShare.create`, or `REVOKE`, an audit database failure would leave the protected mutation committed without an audit trail (violating G5).
  3. Owners soft-deleting a document (`isDeleted: true`) would have been locked out of viewing that document's audit trail if `AUDIT_READ` reused the exact same `isDeleted` filter as `/download`.
  4. Mongoose `Date` fields and unsorted JSON keys in `metadata` can break hash recomputation unless canonicalized with millisecond-exact `timestampIso`.
- **What I Changed / Verified:**
  1. Used a MongoDB partial unique index `{ documentId: 1, recipientId: 1 }` with `partialFilterExpression: { status: 'ACTIVE' }`, preventing duplicate active shares while preserving `REVOKED` history and allowing future re-grants.
  2. Wrapped domain writes and `AuditHead` + `AuditLog` updates inside a single snapshot-isolated ACID transaction (`runAuditTransaction`) with `WriteConflict`/`11000` retry handling and immediate orphan blob cleanup on failed uploads.
  3. Stored deterministic `timestampIso` and recursive key-sorted canonical JSON for `computeAuditEventHash()`.
  4. Permitted owners/admins to inspect deleted documents' `AUDIT_READ` logs while strictly denying non-owners (`403`) and keeping `/view`, `/download`, `/share`, and `/delete` blocked (`404`) after deletion.
- **Associated Git Commit:** [`19af9fc`](../../commit/19af9fc) (`feat(server): implement granular sharing, immediate revocation, and SHA-256 ACID audit trail`)

---

### Entry 5 — Frontend Blob Error Parsing, Vite Env Typing, and Clean Lint Separation
- **Date:** 2026-12-08
- **Prompt Given to AI:**
  > Build the React + Tailwind cybersecurity UI (`LandingPage`, `LoginPage`, `RegisterPage`, `DashboardLayout`, `MyDocumentsPage`, `SharedWithMePage`, `UploadDocumentPage`, `SharedAccessPage`, `AuditTrailPage`, `ProfilePage`, `AdminGovernancePage`) wired exclusively to backend endpoints.
- **What AI Generated:**
  Complete React Router app with Axios CSRF interceptor, `DocumentPreviewModal`, and dashboard pages.
- **What Was Incorrect, Incomplete, or Insecure:**
  1. When Axios requests `/view` or `/download` with `responseType: 'blob'`, HTTP `403` and `415` JSON error payloads arrive wrapped in a `Blob`, hiding the server's revocation or preview-unsupported message unless explicitly decoded.
  2. `tsc -b` reported `TS2339: Property 'env' does not exist on type 'ImportMeta'` because `vite-env.d.ts` had not been added, and `MyDocumentsPage.tsx` had a mismatched `</Link>` closing tag on the delete button.
  3. Exporting `useAuth` directly from `AuthContext.tsx` triggered an ESLint `react-refresh/only-export-components` warning.
- **What I Changed / Verified:**
  1. Added `parseBlobApiError()` in `client/src/services/vaultService.ts` to decode error JSON from Axios error `Blob`s and trigger immediate UI refresh on `403`.
  2. Added `client/src/vite-env.d.ts`, fixed the JSX closing tag, and moved `useAuth` into `client/src/hooks/useAuth.ts`.
  3. Verified `npm --prefix client run lint` (`0` errors, `0` warnings) and `npm --prefix client run build` (`vite build` succeeded).
- **Associated Git Commit:** [`41d5e7c`](../../commit/41d5e7c) (`feat(client): build cybersecurity SaaS UI, auth flows, vault pages, and read-only audit trail`)

---

### Entry 6 — Integration Test Isolation & Hard-Gate G1–G5 Verification
- **Date:** 2026-12-08
- **Prompt Given to AI:**
  > Write Vitest + Supertest integration tests using `MongoMemoryReplSet` covering G1–G5, CSRF, session fixation, upload screening, rate limiting, and admin separation, then run and fix all failures.
- **What AI Generated:**
  Three integration test suites (`accessControl.test.ts`, `auditIntegrity.test.ts`, `authAndSecurity.test.ts`) with `helpers.ts`.
- **What Was Incorrect, Incomplete, or Insecure:**
  1. `authAndSecurity.test.ts` initially cast `headers['set-cookie']` directly to `string[]`, failing `tsc --noEmit`.
  2. `stopTestMongoReplSet` failed with a `TypeError` when `beforeAll` aborted before assigning `replSet`.
  3. On the first full test run, 13/15 tests passed and 2 failed (`storage.objectCount()` expected `0` but received `4` and `3`) because `beforeEach` dropped the MongoDB database between tests without clearing `InMemoryPrivateStorageProvider`.
- **What I Changed / Verified:**
  1. Typed `extractCookieValue` to accept `string | string[] | undefined` and guarded `if (replSet) await replSet.stop()`.
  2. Added `storage.clear()` on `InMemoryPrivateStorageProvider` and called it in `beforeEach` across test suites.
  3. Added tests confirming `VIEW` recipients cannot read another owner's `/api/audit/my-documents` entries and spoofed `.png`/`.svg` uploads are rejected.
  4. Re-ran `npm --prefix server test`: **3 test files passed, 15/15 tests passed**.
- **Associated Git Commit:** [`7f715ae`](../../commit/7f715ae) (`test(security): add Vitest integration tests proving hard gates G1-G5 and security controls`)

---

### Entry 7 — Live MongoDB Atlas & Supabase Integration, UI Hook Stability, and Render Build Readiness
- **Date:** 2026-12-09
- **Prompt Given to AI:**
  > Configure `server/.env` and `client/.env`, connect live MongoDB Atlas (replica-set transactions + indexes) and Supabase private Storage (`trustvault-documents`), verify G1–G5 end-to-end, run all automated checks, and prepare Render + Vercel deployment configuration without committing secrets or auto-deploying.
- **What Was Found During Live Integration & Code Review:**
  1. `DocumentPreviewModal.tsx` listed `onAccessDenied` in its `useEffect` dependency array while `SharedWithMePage.tsx` passed an inline arrow callback (`() => void loadShared()`), causing a 403 revocation error to trigger `loadShared()` -> re-render -> recreate `onAccessDenied` -> re-fetch `/view` repeatedly.
  2. `SharedAccessPage.tsx` depended on `[selectedDocId]` inside its `listOwnedDocuments()` effect, duplicating document list fetches whenever the dropdown selection initialized or changed.
  3. `AuditTrailPage.tsx` and `vaultService.ts` omitted `from`/`to` date filter parameters when calling `getDocumentAuditLogs()` for a specific document, even though the backend controller supported them.
  4. `server/src/app.ts` `/api/health` returned HTTP `200` even when Mongoose was disconnected, and `database.ts` / `server.ts` needed explicit connection event handlers (`error`, `disconnected`), `serverSelectionTimeoutMS`, and sanitized startup error logging.
  5. `README.md` listed `npm install && npm run build` for Render; when `NODE_ENV=production` is set on Render, `npm install` skips `devDependencies` (`typescript`, `@types/*`), breaking `tsc`.
- **What I Changed / Verified:**
  1. Stabilized `onAccessDenied` via `useRef` in `client/src/components/DocumentPreviewModal.tsx`, removed redundant `selectedDocId` dependency in `client/src/pages/SharedAccessPage.tsx`, and wired `from`/`to` filters into `getDocumentAuditLogs()` (`client/src/services/vaultService.ts`, `client/src/pages/AuditTrailPage.tsx`).
  2. Updated `/api/health` to return HTTP `503` when disconnected (`server/src/app.ts`), added connection listeners + `serverSelectionTimeoutMS: 10000` (`server/src/config/database.ts`), sanitized fatal startup error output (`server/src/server.ts`), and added `/api/health` + CORS integration tests (`server/src/tests/authAndSecurity.test.ts`).
  3. Updated Render build instructions in `README.md` (`npm install --include=dev && npm run build`) and expanded `docs/ARCHITECTURE.md` with MongoDB index & cross-origin deployment details.
  4. Verified live MongoDB Atlas (3-node replica set, snapshot transactions) and private Supabase Storage (`trustvault-documents`, `public: false`, direct unauthenticated URLs returning HTTP `400`), along with a full live two-account G1–G5 end-to-end API run (33 chained audit events verified via `/api/audit/verify`). Note: a subsequent server boot check after an environment restart encountered an Atlas IP whitelist error, confirming that Atlas Network Access must include the active client/Render IP.
- **Associated Git Commit:** [`45e38fb`](../../commit/45e38fb) (`fix(integration): harden DB health/error handling, UI preview/filter state, and Render build docs`)
