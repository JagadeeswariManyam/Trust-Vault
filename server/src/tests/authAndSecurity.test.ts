import argon2 from 'argon2';
import { Express } from 'express';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { User } from '../models/User.js';
import {
  buildTestApp,
  createSamplePdfBuffer,
  loginAgent,
  registerAndAuthAgent,
  startTestMongoReplSet,
  stopTestMongoReplSet,
} from './helpers.js';

function extractCookieValue(
  setCookieHeader: string | string[] | undefined,
  cookieName: string
): string | null {
  if (!setCookieHeader) return null;
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  for (const cookie of list) {
    if (cookie.startsWith(`${cookieName}=`)) {
      return cookie.split(';')[0].slice(cookieName.length + 1);
    }
  }
  return null;
}

describe('Authentication, Input Validation, Upload Screening, CSRF, Session Fixation & Rate Limiting', () => {
  let replSet: MongoMemoryReplSet;
  let app: Express;

  beforeAll(async () => {
    replSet = await startTestMongoReplSet();
    app = buildTestApp({ maxFileSizeMb: '1' }).app;
  });

  afterAll(async () => {
    await stopTestMongoReplSet(replSet);
  });

  beforeEach(async () => {
    await mongoose.connection.db!.dropDatabase();
  });

  it('enforces CSRF tokens on state-changing routes', async () => {
    const agent = request.agent(app);
    await agent.get('/api/auth/csrf-token').expect(200);

    // Missing CSRF header
    const missingRes = await agent
      .post('/api/auth/register')
      .send({
        fullName: 'CSRF Tester',
        email: 'csrf@trustvault.test',
        password: 'StrongPassword!123',
        confirmPassword: 'StrongPassword!123',
      })
      .expect(403);
    expect(missingRes.body.error.code).toBe('CSRF_TOKEN_INVALID');

    // Forged CSRF header
    const forgedRes = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', 'forged-token-value')
      .send({
        fullName: 'CSRF Tester',
        email: 'csrf@trustvault.test',
        password: 'StrongPassword!123',
        confirmPassword: 'StrongPassword!123',
      })
      .expect(403);
    expect(forgedRes.body.error.code).toBe('CSRF_TOKEN_INVALID');
  });

  it('prevents duplicate email registration, password hash leakage, and role escalation', async () => {
    const agent = request.agent(app);
    const csrfRes = await agent.get('/api/auth/csrf-token').expect(200);
    const csrf = csrfRes.body.data.csrfToken as string;

    const regRes = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'Normal User',
        email: 'normal@trustvault.test',
        password: 'StrongPassword!123',
        confirmPassword: 'StrongPassword!123',
        role: 'ADMIN', // Attempted privilege escalation
      })
      .expect(201);

    expect(regRes.body.data.user.role).toBe('USER');
    expect(regRes.body.data.user.passwordHash).toBeUndefined();

    // Duplicate email rejected with 409
    const freshCsrf = regRes.body.data.csrfToken as string;
    const dupAgent = request.agent(app);
    const dupCsrfRes = await dupAgent.get('/api/auth/csrf-token').expect(200);
    await dupAgent
      .post('/api/auth/register')
      .set('X-CSRF-Token', dupCsrfRes.body.data.csrfToken)
      .send({
        fullName: 'Duplicate User',
        email: 'normal@trustvault.test',
        password: 'StrongPassword!123',
        confirmPassword: 'StrongPassword!123',
      })
      .expect(409);

    expect(freshCsrf).toBeTruthy();
  });

  it('regenerates session ID on login to prevent session fixation and invalidates on logout', async () => {
    await registerAndAuthAgent(app, {
      fullName: 'Session Tester',
      email: 'session@trustvault.test',
      password: 'StrongPassword!123',
    });

    const agent = request.agent(app);
    const preAuthCsrf = await agent.get('/api/auth/csrf-token').expect(200);
    const preSessionCookie = extractCookieValue(
      preAuthCsrf.headers['set-cookie'],
      'tv.sid'
    );

    const loginRes = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', preAuthCsrf.body.data.csrfToken)
      .send({
        email: 'session@trustvault.test',
        password: 'StrongPassword!123',
      })
      .expect(200);

    const postSessionCookie = extractCookieValue(
      loginRes.headers['set-cookie'],
      'tv.sid'
    );

    expect(preSessionCookie).toBeTruthy();
    expect(postSessionCookie).toBeTruthy();
    expect(postSessionCookie).not.toBe(preSessionCookie);

    // Invalid cookie rejected
    await request(app)
      .get('/api/auth/me')
      .set('Cookie', 'tv.sid=s%3Afake-forged-session-id.signature')
      .expect(401);

    // Logout destroys session
    await agent
      .post('/api/auth/logout')
      .set('X-CSRF-Token', loginRes.body.data.csrfToken)
      .expect(200);

    await agent.get('/api/auth/me').expect(401);
  });

  it('rejects oversized uploads, spoofed file signatures, dangerous files, malformed IDs, and invalid shares', async () => {
    const user = await registerAndAuthAgent(app, {
      fullName: 'Upload Validator',
      email: 'upload-val@trustvault.test',
      password: 'StrongPassword!123',
    });
    await registerAndAuthAgent(app, {
      fullName: 'Peer User',
      email: 'peer-val@trustvault.test',
      password: 'StrongPassword!123',
    });

    // Executable MZ bytes disguised as PDF
    await user.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', user.csrfToken)
      .attach('file', Buffer.from('MZ\x90\x00spoofed-exe-payload'), {
        filename: 'spoofed.pdf',
        contentType: 'application/pdf',
      })
      .expect(415);

    // Dangerous HTML file rejected
    await user.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', user.csrfToken)
      .attach('file', Buffer.from('<html><script>alert(1)</script></html>'), {
        filename: 'xss.html',
        contentType: 'text/html',
      })
      .expect(415);

    // Spoofed PNG (plain text pretending to be PNG) rejected
    await user.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', user.csrfToken)
      .attach('file', Buffer.from('not-actually-a-png-image'), {
        filename: 'spoof.png',
        contentType: 'image/png',
      })
      .expect(415);

    // Dangerous SVG rejected
    await user.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', user.csrfToken)
      .attach('file', Buffer.from('<svg onload="alert(1)"></svg>'), {
        filename: 'vector.svg',
        contentType: 'image/svg+xml',
      })
      .expect(415);

    // Oversized file (> 1 MB test limit) rejected with 413
    const oversized = Buffer.alloc(1024 * 1024 + 512, 0x25);
    oversized.write('%PDF-1.4\n', 0, 'ascii');
    await user.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', user.csrfToken)
      .attach('file', oversized, {
        filename: 'huge.pdf',
        contentType: 'application/pdf',
      })
      .expect(413);

    // Malformed ObjectId rejected with 400
    await user.agent.get('/api/documents/not-a-valid-object-id').expect(400);
    await user.agent.get('/api/documents/not-a-valid-object-id/download').expect(400);

    // Upload valid doc and test invalid share conditions
    const okDoc = await user.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', user.csrfToken)
      .attach('file', createSamplePdfBuffer('Valid'), {
        filename: 'valid.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    const docId = okDoc.body.data.document.id as string;

    // Invalid permission string
    await user.agent
      .post('/api/shares')
      .set('X-CSRF-Token', user.csrfToken)
      .send({
        documentId: docId,
        recipientEmail: 'peer-val@trustvault.test',
        permission: 'OWNER',
      })
      .expect(400);

    // Self-sharing refused
    await user.agent
      .post('/api/shares')
      .set('X-CSRF-Token', user.csrfToken)
      .send({
        documentId: docId,
        recipientEmail: 'upload-val@trustvault.test',
        permission: 'VIEW',
      })
      .expect(400);

    // Duplicate active share refused with 409
    await user.agent
      .post('/api/shares')
      .set('X-CSRF-Token', user.csrfToken)
      .send({
        documentId: docId,
        recipientEmail: 'peer-val@trustvault.test',
        permission: 'VIEW',
      })
      .expect(201);

    await user.agent
      .post('/api/shares')
      .set('X-CSRF-Token', user.csrfToken)
      .send({
        documentId: docId,
        recipientEmail: 'peer-val@trustvault.test',
        permission: 'DOWNLOAD',
      })
      .expect(409);
  });

  it('enforces strict separation between ordinary users and ADMIN endpoints', async () => {
    const ordinary = await registerAndAuthAgent(app, {
      fullName: 'Ordinary User',
      email: 'ordinary@trustvault.test',
      password: 'StrongPassword!123',
    });

    await ordinary.agent.get('/api/admin/users').expect(403);
    await ordinary.agent.get('/api/admin/documents').expect(403);
    await ordinary.agent.get('/api/admin/audit').expect(403);
    await ordinary.agent.get('/api/audit/verify').expect(403);

    const adminHash = await argon2.hash('AdminStrongPass!123', {
      type: argon2.argon2id,
    });
    await User.create({
      fullName: 'Admin User',
      email: 'admin-sep@trustvault.test',
      passwordHash: adminHash,
      role: 'ADMIN',
      isActive: true,
    });

    const admin = await loginAgent(app, 'admin-sep@trustvault.test', 'AdminStrongPass!123');
    await admin.agent.get('/api/admin/users').expect(200);
    await admin.agent.get('/api/admin/documents').expect(200);
    await admin.agent.get('/api/admin/audit').expect(200);
    await admin.agent.get('/api/audit/verify').expect(200);
  });

  it('rate limits brute-force authentication attempts with HTTP 429', async () => {
    const { app: strictApp } = buildTestApp({ authMax: 3 });
    const agent = request.agent(strictApp);
    const csrfRes = await agent.get('/api/auth/csrf-token').expect(200);
    const csrf = csrfRes.body.data.csrfToken as string;

    for (let i = 0; i < 3; i++) {
      await agent
        .post('/api/auth/login')
        .set('X-CSRF-Token', csrf)
        .send({ email: 'missing@trustvault.test', password: 'WrongPassword!1' })
        .expect(401);
    }

    const throttled = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'missing@trustvault.test', password: 'WrongPassword!1' })
      .expect(429);
    expect(throttled.body.error.code).toBe('AUTH_RATE_LIMITED');
  });

  it('reports health readiness and enforces strict CORS origin allowlisting', async () => {
    const healthRes = await request(app).get('/api/health').expect(200);
    expect(healthRes.body.success).toBe(true);
    expect(healthRes.body.data.status).toBe('ok');
    expect(healthRes.body.data.database).toBe('connected');

    const allowedCors = await request(app)
      .get('/api/health')
      .set('Origin', 'http://localhost:5173')
      .expect(200);
    expect(allowedCors.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(allowedCors.headers['access-control-allow-credentials']).toBe('true');

    const blockedCors = await request(app)
      .get('/api/health')
      .set('Origin', 'https://untrusted-origin.example')
      .expect(403);
    expect(blockedCors.body.error.code).toBe('CORS_FORBIDDEN');
  });
});
