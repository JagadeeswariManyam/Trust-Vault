# TrustVault Threat Model (`THREATS.md`)

This document analyzes the primary attack vectors targeting TrustVault's confidential document-sharing guarantees (**G1–G5**), the concrete mitigations implemented in the codebase, the automated integration tests that verify each defense, and the explicit architectural limitations.

---

## 1. Insecure Direct Object Reference (IDOR)

- **Attack Scenario:** An authenticated attacker (User B) intercepts a request URL or obtains a document ID belonging to User A (e.g., `GET /api/documents/<docId>/download` or `GET /api/documents/<docId>`) and submits direct API requests using their own valid session cookie.
- **Impact:** Unauthorized exposure of confidential documents and private metadata (filename, file size, description, checksum).
- **Mitigation Implemented:** Every document and sharing endpoint passes through `authorizeDocumentAccess()` in `server/src/services/authorizationService.ts`, which resolves the authenticated actor from the server-side session (`req.session.userId`) and validates ownership, admin policy, or an active `DocumentShare` record matching `recipientId: actor._id` and `status: 'ACTIVE'`. No client-supplied `ownerId` or `userId` is ever accepted.
- **Relevant Module / Endpoints:** `server/src/services/authorizationService.ts`; `GET /api/documents/:id`, `GET /api/documents/:id/view`, `GET /api/documents/:id/download`, `DELETE /api/documents/:id`, `POST /api/shares`, `GET /api/shares/document/:documentId`.
- **Proving Test:** `server/src/tests/accessControl.test.ts` — `"G1: Unauthorized user cannot view, download, or inspect private metadata directly or via tampered params"`.

## 2. Document ID Enumeration & Malformed Identifier Probing

- **Attack Scenario:** An attacker iterates over candidate MongoDB ObjectIds or sends malformed strings (e.g., `../`, SQL/NoSQL operators, or invalid hex IDs) to discover valid document IDs or trigger stack-trace leaks.
- **Impact:** Disclosure of internal errors/stack traces or mapping of private document identifiers.
- **Mitigation Implemented:** `authorizeDocumentAccess()` validates identifiers with `mongoose.isValidObjectId()` before any database query, returning a uniform `400 INVALID_DOCUMENT_ID` without Mongoose `CastError` internals. For valid ObjectIds belonging to another user, `403 Forbidden` is returned without disclosing filename, owner, size, or storage key. Storage keys themselves use 128-bit cryptographic randomness plus UUID v4 (`generateStorageKey()`) and are never exposed in any API payload.
- **Relevant Module / Endpoints:** `server/src/services/authorizationService.ts`, `server/src/middleware/errorMiddleware.ts`, `server/src/services/storageService.ts`.
- **Proving Test:** `server/src/tests/authAndSecurity.test.ts` — `"rejects oversized uploads, spoofed file signatures, dangerous files, malformed IDs, and invalid shares"` and `server/src/tests/accessControl.test.ts` (G1).

## 3. Direct API Access Bypassing React UI Controls

- **Attack Scenario:** An attacker ignores the React interface (or un-hides disabled buttons via DevTools) and sends direct `curl` / HTTP requests to backend endpoints.
- **Impact:** Complete bypass if authorization existed only in frontend state or conditional rendering.
- **Mitigation Implemented:** React UI state is purely cosmetic. Authentication (`requireAuth`), CSRF (`csrfProtection`), Zod schema validation (`validateBody`/`validateQuery`), role enforcement (`requireAdmin`), and document policy (`authorizeDocumentAccess`) all execute server-side on every request.
- **Relevant Module / Endpoints:** `server/src/middleware/authMiddleware.ts`, `server/src/routes/*.ts`, `server/src/services/authorizationService.ts`.
- **Proving Test:** `server/src/tests/accessControl.test.ts` (G1, G3, G4 via direct `supertest` HTTP requests without frontend).

## 4. Unauthorized Downloads & Direct Storage URL Leakage

- **Attack Scenario:** A user attempts to bypass backend permission checks by requesting a raw Supabase Storage object URL, guessing a bucket path, or reusing an older signed download link.
- **Impact:** Permanent uncontrolled file exfiltration outside application authorization and audit logging.
- **Mitigation Implemented:** The Supabase Storage bucket is strictly private; `SUPABASE_SERVICE_ROLE_KEY` exists exclusively on the backend. TrustVault never calls `getPublicUrl()` or `createSignedUrl()`. Instead, `SupabaseStorageProvider.downloadObject()` fetches bytes server-side only after `authorizeDocumentAccess()` succeeds, records an audit event, and streams bytes directly from Express with `Cache-Control: no-store`.
- **Relevant Module / Endpoints:** `server/src/services/storageService.ts`, `server/src/controllers/documentController.ts` (`viewDocument`, `downloadDocument`).
- **Proving Test:** `server/src/tests/accessControl.test.ts` (G1 & G2 verifying `storageKey` is never returned in API JSON and `/download` enforces server authorization).

## 5. View-to-Download Permission Escalation

- **Attack Scenario:** A recipient granted `VIEW` permission attempts to (a) call `GET /api/documents/:id/download`, (b) modify a `PATCH /api/shares/:shareId` request to upgrade their own `permission` from `VIEW` to `DOWNLOAD`, or (c) trigger a fallback download on a non-previewable file format (e.g., `.docx`) via `GET /api/documents/:id/view`.
- **Impact:** Unauthorized offline copying of view-restricted documents.
- **Mitigation Implemented:** `authorizeDocumentAccess()` blocks `action === 'DOWNLOAD'` whenever `share.permission !== 'DOWNLOAD'` (`403 DOWNLOAD_FORBIDDEN`). `PATCH /api/shares/:shareId` passes through `authorizeDocumentAccess(..., 'CHANGE_PERMISSION')`, rejecting non-owners/non-admins with `403`. Non-previewable formats on `/view` return `415 PREVIEW_UNSUPPORTED` rather than falling back to `Content-Disposition: attachment`.
- **Relevant Module / Endpoints:** `server/src/services/authorizationService.ts`, `server/src/controllers/documentController.ts`, `server/src/controllers/shareController.ts`.
- **Proving Test:** `server/src/tests/accessControl.test.ts` — `"G3: Permission levels enforced on server (VIEW allows inline preview, blocks download & self-upgrade)"`.

## 6. Reuse of Revoked Links & Prior Identifiers

- **Attack Scenario:** After losing access, a former recipient replays a previously working URL (`/api/documents/:id/view`, `/api/documents/:id/download`) or appends old `shareId`/`shareToken` parameters.
- **Impact:** Continued unauthorized access after revocation.
- **Mitigation Implemented:** TrustVault does not mint long-lived share tokens or signed storage URLs. Revocation atomically updates `DocumentShare.status` to `'REVOKED'` with `revokedAt` in MongoDB inside `runAuditTransaction()`. Any subsequent request queries live `DocumentShare` state, finds no `ACTIVE` record, and rejects immediately with `403 Forbidden`.
- **Relevant Module / Endpoints:** `server/src/controllers/shareController.ts` (`revokeShare`), `server/src/services/authorizationService.ts`.
- **Proving Test:** `server/src/tests/accessControl.test.ts` — `"G2: Immediate revocation invalidates view, download, metadata, and prior tokens instantaneously"`.

## 7. Stale Authorization Caches & HTTP Response Caching

- **Attack Scenario:** Cached permission decisions in application memory/Redis or `ETag`/`Cache-Control` browser disk caching allow a revoked user to view/download a previously fetched document.
- **Impact:** Delayed revocation window (violating G2).
- **Mitigation Implemented:** `authorizeDocumentAccess()` performs zero in-memory or Redis caching—every request hits live MongoDB state. `app.set('etag', false)` disables conditional `304` caching, and `/view` and `/download` set `Cache-Control: no-store, no-cache, must-revalidate, private`, `Pragma: no-cache`, and `Expires: 0`.
- **Relevant Module / Endpoints:** `server/src/app.ts`, `server/src/services/authorizationService.ts`, `server/src/controllers/documentController.ts`.
- **Proving Test:** `server/src/tests/accessControl.test.ts` (G2 checks `Cache-Control` contains `no-store` and verifies immediate `403` after revocation).

## 8. Session Hijacking & Session Fixation

- **Attack Scenario:** An attacker fixes a victim's pre-login session cookie (`tv.sid`) and hijacks the authenticated session post-login, or reads session identifiers via XSS (`document.cookie`) or unencrypted HTTP.
- **Impact:** Complete account takeover.
- **Mitigation Implemented:** `login` and `register` call `req.session.regenerate()` before setting `req.session.userId` and rotating the CSRF token, invalidating any pre-authentication session ID. Cookies are `httpOnly: true`, `secure: true` in production (with `trust proxy` enabled for Render TLS termination), `sameSite` configured properly, and backed by MongoDB via `connect-mongo`. Logout calls `req.session.destroy()` and clears the cookie.
- **Relevant Module / Endpoints:** `server/src/controllers/authController.ts`, `server/src/app.ts`, `server/src/middleware/authMiddleware.ts`.
- **Proving Test:** `server/src/tests/authAndSecurity.test.ts` — `"regenerates session ID on login to prevent session fixation and invalidates on logout"`.

## 9. Cross-Site Request Forgery (CSRF)

- **Attack Scenario:** A malicious third-party website induces an authenticated user's browser to send a forged `POST /api/shares` or `DELETE /api/documents/:id` request with automatic session cookies attached.
- **Impact:** Silent document sharing, permission changes, or deletion without user consent.
- **Mitigation Implemented:** Every state-changing route (`POST`, `PUT`, `PATCH`, `DELETE`) enforces `csrfProtection` (`server/src/middleware/csrfMiddleware.ts`), which validates `X-CSRF-Token` against the server-side `req.session.csrfToken` using `crypto.timingSafeEqual()`. Strict CORS allowlisting (`FRONTEND_URL` exact origin, no wildcards) prevents malicious origins from reading `GET /api/auth/csrf-token` or sending custom headers.
- **Relevant Module / Endpoints:** `server/src/middleware/csrfMiddleware.ts`, `server/src/app.ts`.
- **Proving Test:** `server/src/tests/authAndSecurity.test.ts` — `"enforces CSRF tokens on state-changing routes"`.

## 10. Brute-Force Login & Credential Stuffing

- **Attack Scenario:** Automated scripts submit high-volume login/registration attempts against `/api/auth/login` or enumerate registered emails via password verification timing differences.
- **Impact:** Account compromise or service degradation.
- **Mitigation Implemented:** Authentication routes enforce a dedicated strict rate limiter (`AUTH_RATE_LIMIT_MAX_REQUESTS`, default 15 per 15 min window) returning HTTP `429 AUTH_RATE_LIMITED`. Passwords use memory-hard Argon2id (`memoryCost: 65536`, `timeCost: 3`), and unknown emails run a dummy Argon2id verification to equalize response timing.
- **Relevant Module / Endpoints:** `server/src/middleware/rateLimitMiddleware.ts`, `server/src/controllers/authController.ts`.
- **Proving Test:** `server/src/tests/authAndSecurity.test.ts` — `"rate limits brute-force authentication attempts with HTTP 429"`.

## 11. Malicious File Uploads & Content-Type Spoofing

- **Attack Scenario:** An attacker uploads an executable (`malware.exe` renamed to `invoice.pdf`), XSS-bearing HTML/SVG file, or oversized payload to exhaust memory or execute scripts in a viewer's browser.
- **Impact:** Stored XSS, server memory DoS, or malware distribution.
- **Mitigation Implemented:** Multer enforces configurable `MAX_FILE_SIZE_MB` limits (`413 Payload Too Large`). `validateUploadedFile()` verifies extension allowlist, declared MIME match, AND binary magic bytes / UTF-8 / JSON / DOCX structure (`%PDF-`, PNG header, JPEG SOI, WEBP RIFF, no NUL/PE/ELF headers in text). Preview responses send `X-Content-Type-Options: nosniff` and safe `Content-Type` headers.
- **Relevant Module / Endpoints:** `server/src/utils/fileValidation.ts`, `server/src/routes/documentRoutes.ts`.
- **Proving Test:** `server/src/tests/authAndSecurity.test.ts` — `"rejects oversized uploads, spoofed file signatures, dangerous files, malformed IDs, and invalid shares"`.

## 12. Audit Log Modification or Deletion

- **Attack Scenario:** A malicious user or compromised client attempts to delete/edit audit entries via API endpoints, Mongoose queries, or direct database edits to erase traces of unauthorized access.
- **Impact:** Loss of forensic accountability (violating G5).
- **Mitigation Implemented:** Zero `PUT`, `PATCH`, or `DELETE` audit routes exist. Mongoose pre-hooks on `AuditLog` reject `updateOne`, `updateMany`, `findOneAndUpdate`, `deleteOne`, `deleteMany`, and `findOneAndDelete`. Every entry is linked in a sequential SHA-256 chain (`eventHash = SHA256(previousHash + ":" + canonicalPayload)`), and `verifyAuditChain()` recomputes every link, timestamp ISO parity, sequence continuity, and `AuditHead` consistency.
- **Relevant Module / Endpoints:** `server/src/models/AuditLog.ts`, `server/src/services/auditService.ts`, `GET /api/audit/verify`.
- **Proving Test:** `server/src/tests/auditIntegrity.test.ts` — `"rejects audit modification/deletion via API and Mongoose, and detects raw DB tampering or gaps"` & `"detects sequence gaps if a raw MongoDB record is deleted"`.

## 13. Concurrent Audit Writes & Partial Protected Operations

- **Attack Scenario:** Simultaneous requests race to read `AuditHead`, causing duplicate `sequenceNumber`s, forked chains, or a protected write (`UPLOAD`/`SHARE`/`REVOKE`) succeeding even though its audit log write failed.
- **Impact:** Broken hash chain or un-audited sensitive actions.
- **Mitigation Implemented:** `runAuditTransaction()` wraps the protected domain mutation AND `appendAuditEventInSession()` inside one MongoDB ACID snapshot transaction (`WriteConcern: majority`). Compare-and-set on `AuditHead` (`lastSequenceNumber` + `lastEventHash`) plus unique indexes on `sequenceNumber`, `eventId`, and `eventHash` trigger clean transaction aborts and retries on `WriteConflict`/`TransientTransactionError`. Any non-transient audit failure aborts the entire transaction (and deletes any newly uploaded Supabase Storage object).
- **Relevant Module / Endpoints:** `server/src/services/auditService.ts`, `server/src/controllers/documentController.ts`, `server/src/controllers/shareController.ts`.
- **Proving Test:** `server/src/tests/auditIntegrity.test.ts` — `"serializes concurrent audit writes cleanly without duplicate sequence numbers or broken chains"` & `"rolls back protected operations completely if audit write fails (upload, share, revoke)"`.

## 14. Privilege Escalation (Role & Admin Separation)

- **Attack Scenario:** A standard user sends `{"role": "ADMIN"}` during registration, or calls `/api/admin/users`, `/api/admin/documents`, `/api/admin/audit`, or `/api/audit/verify` directly.
- **Impact:** Full tenant compromise and global audit visibility.
- **Mitigation Implemented:** `register` strictly ignores client-supplied roles and hardcodes `role: 'USER'`. Admin accounts can only be created out-of-band via `bootstrapAdmin.ts`. Every `/api/admin/*` route and `/api/audit/verify` enforces `requireAuth` followed by `requireAdmin` (`403 Forbidden`).
- **Relevant Module / Endpoints:** `server/src/controllers/authController.ts`, `server/src/middleware/authMiddleware.ts`, `server/src/scripts/bootstrapAdmin.ts`, `server/src/routes/adminRoutes.ts`.
- **Proving Test:** `server/src/tests/authAndSecurity.test.ts` — `"prevents duplicate email registration, password hash leakage, and role escalation"` & `"enforces strict separation between ordinary users and ADMIN endpoints"`.

## 15. Unauthorized Document Deletion

- **Attack Scenario:** A shared recipient (even with `DOWNLOAD` permission) or unshared user sends `DELETE /api/documents/:id` targeting another user's document.
- **Impact:** Malicious data destruction / denial of availability.
- **Mitigation Implemented:** `deleteDocument` calls `authorizeDocumentAccess(..., 'DELETE')`, which permits ONLY the document's `ownerId` or an `ADMIN`. Recipients with `VIEW` or `DOWNLOAD` shares receive `403 Forbidden` and generate an `ACCESS_DENIED` audit log entry.
- **Relevant Module / Endpoints:** `server/src/controllers/documentController.ts` (`deleteDocument`), `server/src/services/authorizationService.ts`.
- **Proving Test:** `server/src/tests/accessControl.test.ts` — `"G4: Owner-only control blocks non-owners from sharing, revoking, deleting, or reading audit logs"`.

---

## Honest Architectural Limitations

1. **Browser Screen Capture in `VIEW` Mode:** No web application can cryptographically prevent an authorized viewer whose browser renders pixels (PDF, image, text) from taking a screenshot, inspecting network memory blobs, or photographing their screen. TrustVault enforces `VIEW` vs `DOWNLOAD` strictly at the HTTP API boundary (`GET /download` returns HTTP `403` for `VIEW` recipients) and never misrepresents `VIEW` as DRM.
2. **Privileged Database Administrator Threat:** While SHA-256 hash chaining detects post-hoc tampering, deletion, or reordering by compromised app paths or partial DB edits, a malicious actor possessing full direct read/write access to the MongoDB database could theoretically truncate and recompute the entire `AuditLog` + `AuditHead` chain from sequence `#1`. Defending against a full DBA compromise requires periodic **external cryptographic anchoring** (e.g., publishing `AuditHead.lastEventHash` to an external immutable WORM store, S3 Object Lock, or append-only transparency log).
3. **403 vs 404 Existence Oracle:** Returning `403 Forbidden` for valid unshared ObjectIds and `404 Not Found` for nonexistent ObjectIds satisfies strict API testing semantics while technically distinguishing existing from nonexistent 96-bit MongoDB ObjectIds; if maximum existence privacy were desired over semantic `403` vs `404` status codes, both could be unified to `404`.
