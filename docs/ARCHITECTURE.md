# TrustVault Architecture Guide

## System Overview

TrustVault follows a strict zero-trust server-enforced architecture across four independent layers:

1. **Client (`client/`)**: React + Vite + TypeScript SPA hosted on Vercel. Performs client-side UX validation (React Hook Form + Zod) and never acts as an authorization boundary. Never receives Supabase credentials, storage object keys, or reusable file URLs.
2. **Backend API (`server/`)**: Node.js + Express + TypeScript REST API hosted on Render. Enforces session authentication, CSRF verification, input validation, centralized policy evaluation, private file streaming, and transactional audit logging.
3. **Database (`MongoDB Atlas`)**: Replica-set backed persistence storing `User`, `Document`, `DocumentShare`, `AuditLog`, `AuditHead`, and `sessions`. Multi-document ACID transactions couple security state changes with append-only audit writes.
4. **Private Blob Storage (`Supabase Storage`)**: Private bucket accessed solely via `SUPABASE_SERVICE_ROLE_KEY` on the backend using unpredictable random object keys (`vault/<uuid>-<128bit-hex>.<ext>`).

## Request Authorization Flow

```
Client Request
  │
  ├─► Helmet + Strict CORS (FRONTEND_URL only, credentials: true)
  ├─► express-rate-limit (API + strict Auth limiters)
  ├─► express-session + connect-mongo (tv.sid HTTP-only cookie)
  ├─► csrfProtection (timing-safe X-CSRF-Token vs session.csrfToken)
  ├─► requireAuth (live User lookup checking isActive === true)
  ├─► authorizeDocumentAccess({ actor, documentId, action })
  │     ├─ Rejects malformed ObjectIds (400)
  │     ├─ Rejects missing / soft-deleted docs (404)
  │     ├─ Grants OWNER / ADMIN according to policy
  │     └─ Queries DocumentShare (status === 'ACTIVE', zero cache)
  │         ├─ Denies missing share (403 + ACCESS_DENIED audit)
  │         └─ Denies DOWNLOAD when permission === 'VIEW' (403)
  ├─► SupabaseStorageProvider.downloadObject(document.storageKey)
  ├─► recordAuditEvent / runAuditTransaction (SHA-256 chain)
  └─► Stream bytes with Cache-Control: no-store + X-Content-Type-Options: nosniff
```

## Administrative Access Policy

- Public registration (`POST /api/auth/register`) unconditionally assigns `role: 'USER'`.
- Administrators (`role: 'ADMIN'`) can only be provisioned via the out-of-band CLI bootstrap script (`npm --prefix server run bootstrap:admin`) using environment variables (`ADMIN_BOOTSTRAP_NAME`, `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD`).
- Admins are restricted to server-enforced governance routes (`/api/admin/users`, `/api/admin/documents`, `/api/admin/audit`, `/api/audit/verify`) and document governance actions (`authorizeDocumentAccess`). Every admin action is logged in `AuditLog` with the admin's `actorId`.

## Data Model & Index Design (MongoDB Atlas)

- **`User`:** Unique `email` index, `role` index, `passwordHash` marked `select: false` and stripped by `toJSON`/`toObject`.
- **`Document`:** Unique `storageKey` index (never returned in API JSON), compound `{ ownerId, isDeleted, createdAt }` and `{ isDeleted, createdAt }` indexes.
- **`DocumentShare`:** Partial unique index on `{ documentId: 1, recipientId: 1 }` with `partialFilterExpression: { status: 'ACTIVE' }` so duplicate active shares are prevented while preserving historical `REVOKED` records and supporting re-sharing later.
- **`AuditLog` & `AuditHead`:** Unique indexes on `eventId`, `sequenceNumber`, and `eventHash`; Mongoose pre-hooks reject `update*`/`delete*`/`replaceOne` mutations; `AuditHead` acts as a compare-and-set cursor (`GLOBAL_AUDIT_HEAD`) inside snapshot ACID transactions.
- **`sessions`:** Managed by `connect-mongo` with native TTL cleanup matching `SESSION_MAX_AGE_MS`.

## Cross-Origin Production Topology (Vercel + Render)

- **Health Check:** `GET /api/health` verifies live Mongoose connection readiness (`200` when connected, `503` when degraded/disconnected).
- **Cross-Origin Cookies & CSRF:** In production (`NODE_ENV=production`), `trust proxy = 1` trusts Render's TLS terminator, session cookies use `HttpOnly; Secure; SameSite=None`, CORS strictly allows `FRONTEND_URL` with `credentials: true`, and state-changing requests require a session-bound `X-CSRF-Token` verified with `crypto.timingSafeEqual`.
