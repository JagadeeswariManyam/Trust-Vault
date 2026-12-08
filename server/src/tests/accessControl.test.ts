import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Express } from 'express';
import { InMemoryPrivateStorageProvider } from '../services/storageService.js';
import {
  buildTestApp,
  createSampleDocxBuffer,
  createSamplePdfBuffer,
  registerAndAuthAgent,
  startTestMongoReplSet,
  stopTestMongoReplSet,
} from './helpers.js';

describe('Hard Gates G1-G4: Authorization, Revocation, Permissions & Owner Control', () => {
  let replSet: MongoMemoryReplSet;
  let app: Express;
  let storage: InMemoryPrivateStorageProvider;

  beforeAll(async () => {
    replSet = await startTestMongoReplSet();
    const built = buildTestApp();
    app = built.app;
    storage = built.storage;
  });

  afterAll(async () => {
    await stopTestMongoReplSet(replSet);
  });

  beforeEach(async () => {
    await mongoose.connection.db!.dropDatabase();
    storage.clear();
  });

  it('G1: Unauthorized user cannot view, download, or inspect private metadata directly or via tampered params', async () => {
    const userA = await registerAndAuthAgent(app, {
      fullName: 'Alice Owner',
      email: 'alice@trustvault.test',
      password: 'StrongPassword!123',
    });
    const userB = await registerAndAuthAgent(app, {
      fullName: 'Bob Attacker',
      email: 'bob@trustvault.test',
      password: 'StrongPassword!123',
    });

    const uploadRes = await userA.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', userA.csrfToken)
      .attach('file', createSamplePdfBuffer('Top Secret A'), {
        filename: 'board-minutes.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);

    const docId = uploadRes.body.data.document.id as string;
    expect(uploadRes.body.data.document.sharingStatus).toBe('PRIVATE');
    expect(uploadRes.body.data.document.storageKey).toBeUndefined();
    expect(storage.objectCount()).toBe(1);

    // Direct metadata access rejected
    const metaDeny = await userB.agent.get(`/api/documents/${docId}`).expect(403);
    expect(metaDeny.body.data).toBeUndefined();
    expect(JSON.stringify(metaDeny.body)).not.toContain('board-minutes.pdf');

    // Direct view & download rejected
    await userB.agent.get(`/api/documents/${docId}/view`).expect(403);
    await userB.agent.get(`/api/documents/${docId}/download`).expect(403);

    // Parameter / query tampering rejected
    await userB.agent
      .get(`/api/documents/${docId}/download?ownerId=${userA.userId}&shareToken=legacy-token`)
      .expect(403);

    // User B's shared list does not contain User A's private document
    const sharedList = await userB.agent.get('/api/documents/shared').expect(200);
    expect(sharedList.body.data.documents).toHaveLength(0);

    // Direct unauthenticated API call rejected with 401
    await request(app).get(`/api/documents/${docId}/download`).expect(401);
  });

  it('G2: Immediate revocation invalidates view, download, metadata, and prior tokens instantaneously', async () => {
    const owner = await registerAndAuthAgent(app, {
      fullName: 'Alice Owner',
      email: 'alice-g2@trustvault.test',
      password: 'StrongPassword!123',
    });
    const recipient = await registerAndAuthAgent(app, {
      fullName: 'Bob Recipient',
      email: 'bob-g2@trustvault.test',
      password: 'StrongPassword!123',
    });

    const uploadRes = await owner.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', owner.csrfToken)
      .attach('file', createSamplePdfBuffer('M&A Term Sheet'), {
        filename: 'term-sheet.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);

    const docId = uploadRes.body.data.document.id as string;

    const shareRes = await owner.agent
      .post('/api/shares')
      .set('X-CSRF-Token', owner.csrfToken)
      .send({
        documentId: docId,
        recipientEmail: 'bob-g2@trustvault.test',
        permission: 'DOWNLOAD',
      })
      .expect(201);

    const shareId = shareRes.body.data.share.id as string;

    // Recipient can preview and download before revocation
    const viewOk = await recipient.agent.get(`/api/documents/${docId}/view`).expect(200);
    expect(viewOk.headers['cache-control']).toContain('no-store');
    const dlOk = await recipient.agent.get(`/api/documents/${docId}/download`).expect(200);
    expect(dlOk.headers['content-disposition']).toContain('attachment');

    // Owner revokes immediately
    const revokeRes = await owner.agent
      .delete(`/api/shares/${shareId}`)
      .set('X-CSRF-Token', owner.csrfToken)
      .expect(200);
    expect(revokeRes.body.data.share.status).toBe('REVOKED');

    // Immediately refused on the very next request with same ID and old params
    await recipient.agent.get(`/api/documents/${docId}`).expect(403);
    await recipient.agent.get(`/api/documents/${docId}/view`).expect(403);
    await recipient.agent.get(`/api/documents/${docId}/download`).expect(403);
    await recipient.agent
      .get(`/api/documents/${docId}/download?shareId=${shareId}`)
      .expect(403);

    // Shared With Me immediately reflects removal
    const sharedRes = await recipient.agent.get('/api/documents/shared').expect(200);
    expect(sharedRes.body.data.documents).toHaveLength(0);
  });

  it('G3: Permission levels enforced on server (VIEW allows inline preview, blocks download & self-upgrade)', async () => {
    const owner = await registerAndAuthAgent(app, {
      fullName: 'Alice Owner',
      email: 'alice-g3@trustvault.test',
      password: 'StrongPassword!123',
    });
    const viewer = await registerAndAuthAgent(app, {
      fullName: 'Viewer Bob',
      email: 'bob-g3@trustvault.test',
      password: 'StrongPassword!123',
    });

    // Upload previewable PDF
    const pdfUpload = await owner.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', owner.csrfToken)
      .attach('file', createSamplePdfBuffer('View Only Content'), {
        filename: 'policy.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    const pdfId = pdfUpload.body.data.document.id as string;

    const shareRes = await owner.agent
      .post('/api/shares')
      .set('X-CSRF-Token', owner.csrfToken)
      .send({
        documentId: pdfId,
        recipientEmail: 'bob-g3@trustvault.test',
        permission: 'VIEW',
      })
      .expect(201);
    const shareId = shareRes.body.data.share.id as string;

    // Preview succeeds with inline disposition
    const viewRes = await viewer.agent.get(`/api/documents/${pdfId}/view`).expect(200);
    expect(viewRes.headers['content-disposition']).toContain('inline');

    // Download endpoint strictly refuses VIEW-only user with 403
    const dlDeny = await viewer.agent.get(`/api/documents/${pdfId}/download`).expect(403);
    expect(dlDeny.body.error.code).toBe('DOWNLOAD_FORBIDDEN');

    // Viewer cannot escalate their own share permission to DOWNLOAD
    await viewer.agent
      .patch(`/api/shares/${shareId}`)
      .set('X-CSRF-Token', viewer.csrfToken)
      .send({ permission: 'DOWNLOAD' })
      .expect(403);

    // Non-previewable DOCX shared as VIEW must NOT fall back to download bypass
    const docxUpload = await owner.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', owner.csrfToken)
      .attach('file', createSampleDocxBuffer(), {
        filename: 'contract.docx',
        contentType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      })
      .expect(201);
    const docxId = docxUpload.body.data.document.id as string;

    await owner.agent
      .post('/api/shares')
      .set('X-CSRF-Token', owner.csrfToken)
      .send({
        documentId: docxId,
        recipientEmail: 'bob-g3@trustvault.test',
        permission: 'VIEW',
      })
      .expect(201);

    const docxView = await viewer.agent.get(`/api/documents/${docxId}/view`).expect(415);
    expect(docxView.body.error.code).toBe('PREVIEW_UNSUPPORTED');
    await viewer.agent.get(`/api/documents/${docxId}/download`).expect(403);
  });

  it('G4: Owner-only control blocks non-owners from sharing, revoking, deleting, or reading audit logs', async () => {
    const owner = await registerAndAuthAgent(app, {
      fullName: 'Alice Owner',
      email: 'alice-g4@trustvault.test',
      password: 'StrongPassword!123',
    });
    const userB = await registerAndAuthAgent(app, {
      fullName: 'Bob NonOwner',
      email: 'bob-g4@trustvault.test',
      password: 'StrongPassword!123',
    });
    await registerAndAuthAgent(app, {
      fullName: 'Charlie Target',
      email: 'charlie-g4@trustvault.test',
      password: 'StrongPassword!123',
    });

    const uploadRes = await owner.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', owner.csrfToken)
      .attach('file', createSamplePdfBuffer('Owner Controlled'), {
        filename: 'audit-control.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    const docId = uploadRes.body.data.document.id as string;

    // Owner shares with Charlie (DOWNLOAD) and Bob (DOWNLOAD)
    const charlieShare = await owner.agent
      .post('/api/shares')
      .set('X-CSRF-Token', owner.csrfToken)
      .send({
        documentId: docId,
        recipientEmail: 'charlie-g4@trustvault.test',
        permission: 'DOWNLOAD',
      })
      .expect(201);
    const charlieShareId = charlieShare.body.data.share.id as string;

    await owner.agent
      .post('/api/shares')
      .set('X-CSRF-Token', owner.csrfToken)
      .send({
        documentId: docId,
        recipientEmail: 'bob-g4@trustvault.test',
        permission: 'DOWNLOAD',
      })
      .expect(201);

    // Even with DOWNLOAD permission, Bob CANNOT share, inspect recipients, revoke Charlie, delete doc, or read doc audit logs
    await userB.agent
      .post('/api/shares')
      .set('X-CSRF-Token', userB.csrfToken)
      .send({
        documentId: docId,
        recipientEmail: 'someone@trustvault.test',
        permission: 'VIEW',
      })
      .expect(403);

    await userB.agent.get(`/api/shares/document/${docId}`).expect(403);

    await userB.agent
      .delete(`/api/shares/${charlieShareId}`)
      .set('X-CSRF-Token', userB.csrfToken)
      .expect(403);

    await userB.agent
      .delete(`/api/documents/${docId}`)
      .set('X-CSRF-Token', userB.csrfToken)
      .expect(403);

    await userB.agent.get(`/api/audit/document/${docId}`).expect(403);

    // Even while Bob holds DOWNLOAD permission, Bob's /api/audit/my-documents must NEVER leak Alice's document audit events
    const bobAuditRes = await userB.agent.get('/api/audit/my-documents').expect(200);
    const leakedDocEvents = (
      bobAuditRes.body.data.logs as Array<{ document?: { id: string } | null }>
    ).filter((entry) => entry.document?.id === docId);
    expect(leakedDocEvents).toHaveLength(0);

    // Owner CAN delete document, removing storage object & marking inaccessible
    await owner.agent
      .delete(`/api/documents/${docId}`)
      .set('X-CSRF-Token', owner.csrfToken)
      .expect(200);

    expect(storage.objectCount()).toBe(0);
    await owner.agent.get(`/api/documents/${docId}/download`).expect(404);
  });
});
