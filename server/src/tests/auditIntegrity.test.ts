import argon2 from 'argon2';
import { Express } from 'express';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditLog } from '../models/AuditLog.js';
import { DocumentModel } from '../models/Document.js';
import { DocumentShare } from '../models/DocumentShare.js';
import { User } from '../models/User.js';
import { recordAuditEvent, verifyAuditChain } from '../services/auditService.js';
import { InMemoryPrivateStorageProvider } from '../services/storageService.js';
import {
  buildTestApp,
  createSamplePdfBuffer,
  loginAgent,
  registerAndAuthAgent,
  startTestMongoReplSet,
  stopTestMongoReplSet,
} from './helpers.js';

describe('Hard Gate G5: Audit Trail Completeness, Atomicity & Hash-Chain Integrity', () => {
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
    vi.restoreAllMocks();
    await mongoose.connection.db!.dropDatabase();
    storage.clear();
  });

  it('records exactly one chained audit entry per protected action and verifies hash chain', async () => {
    const adminPasswordHash = await argon2.hash('AdminStrongPass!123', {
      type: argon2.argon2id,
    });
    await User.create({
      fullName: 'Security Admin',
      email: 'admin@trustvault.test',
      passwordHash: adminPasswordHash,
      role: 'ADMIN',
      isActive: true,
    });

    const owner = await registerAndAuthAgent(app, {
      fullName: 'Alice Owner',
      email: 'alice-g5@trustvault.test',
      password: 'StrongPassword!123',
    });
    const bob = await registerAndAuthAgent(app, {
      fullName: 'Bob Recipient',
      email: 'bob-g5@trustvault.test',
      password: 'StrongPassword!123',
    });

    // UPLOAD (1)
    const uploadRes = await owner.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', owner.csrfToken)
      .attach('file', createSamplePdfBuffer('Audited PDF'), {
        filename: 'audited.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    const docId = uploadRes.body.data.document.id as string;

    // SHARE (1)
    const shareRes = await owner.agent
      .post('/api/shares')
      .set('X-CSRF-Token', owner.csrfToken)
      .send({
        documentId: docId,
        recipientEmail: 'bob-g5@trustvault.test',
        permission: 'VIEW',
      })
      .expect(201);
    const shareId = shareRes.body.data.share.id as string;

    // PERMISSION_CHANGE (1)
    await owner.agent
      .patch(`/api/shares/${shareId}`)
      .set('X-CSRF-Token', owner.csrfToken)
      .send({ permission: 'DOWNLOAD' })
      .expect(200);

    // VIEW (1) & DOWNLOAD (1)
    await bob.agent.get(`/api/documents/${docId}/view`).expect(200);
    await bob.agent.get(`/api/documents/${docId}/download`).expect(200);

    // REVOKE (1)
    await owner.agent
      .delete(`/api/shares/${shareId}`)
      .set('X-CSRF-Token', owner.csrfToken)
      .expect(200);

    // DELETE (1)
    await owner.agent
      .delete(`/api/documents/${docId}`)
      .set('X-CSRF-Token', owner.csrfToken)
      .expect(200);

    // LOGOUT (1) + LOGIN (1)
    await bob.agent
      .post('/api/auth/logout')
      .set('X-CSRF-Token', bob.csrfToken)
      .expect(200);
    await loginAgent(app, 'bob-g5@trustvault.test', 'StrongPassword!123');

    const docLogs = await AuditLog.find({ documentId: docId }).sort({ sequenceNumber: 1 });
    const actions = docLogs.map((l) => l.action);
    expect(actions).toEqual([
      'UPLOAD',
      'SHARE',
      'PERMISSION_CHANGE',
      'VIEW',
      'DOWNLOAD',
      'REVOKE',
      'DELETE',
    ]);

    // Verify exact metadata & actor attribution
    expect(docLogs[0].actorId?.toString()).toBe(owner.userId);
    expect(docLogs[1].targetUserId?.toString()).toBe(bob.userId);
    expect(docLogs[3].actorId?.toString()).toBe(bob.userId);
    expect(docLogs[4].actorId?.toString()).toBe(bob.userId);
    expect(docLogs[5].actorId?.toString()).toBe(owner.userId);

    // Verify admin verification endpoint succeeds
    const adminSession = await loginAgent(
      app,
      'admin@trustvault.test',
      'AdminStrongPass!123'
    );
    const verifyRes = await adminSession.agent.get('/api/audit/verify').expect(200);
    expect(verifyRes.body.data.verification.valid).toBe(true);
    expect(verifyRes.body.data.verification.totalEvents).toBeGreaterThanOrEqual(11);
  });

  it('rejects audit modification/deletion via API and Mongoose, and detects raw DB tampering or gaps', async () => {
    const owner = await registerAndAuthAgent(app, {
      fullName: 'Alice Audit',
      email: 'alice-tamper@trustvault.test',
      password: 'StrongPassword!123',
    });

    const uploadRes = await owner.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', owner.csrfToken)
      .attach('file', createSamplePdfBuffer('Immutable'), {
        filename: 'immutable.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    const docId = uploadRes.body.data.document.id as string;

    // Application routes do not expose audit update/delete endpoints
    await owner.agent
      .delete(`/api/audit/document/${docId}`)
      .set('X-CSRF-Token', owner.csrfToken)
      .expect(404);
    await owner.agent
      .patch(`/api/audit/document/${docId}`)
      .set('X-CSRF-Token', owner.csrfToken)
      .send({ action: 'VIEW' })
      .expect(404);

    // Mongoose ODM hooks forbid update/delete
    await expect(
      AuditLog.updateOne({ sequenceNumber: 1 }, { $set: { action: 'VIEW' } })
    ).rejects.toThrow(/append-only/i);
    await expect(AuditLog.deleteOne({ sequenceNumber: 1 })).rejects.toThrow(/append-only/i);

    // Valid before tampering
    const beforeTamper = await verifyAuditChain();
    expect(beforeTamper.valid).toBe(true);

    // Deliberately tamper with record #1 at raw MongoDB collection driver level
    await mongoose.connection.db!
      .collection('auditlogs')
      .updateOne({ sequenceNumber: 1 }, { $set: { 'metadata.email': 'tampered@evil.com' } });

    const afterTamper = await verifyAuditChain();
    expect(afterTamper.valid).toBe(false);
    expect(afterTamper.failedSequenceNumber).toBe(1);
    expect(afterTamper.failureReason).toMatch(/tamper|hash mismatch/i);
  });

  it('detects sequence gaps if a raw MongoDB record is deleted', async () => {
    const owner = await registerAndAuthAgent(app, {
      fullName: 'Alice Gap',
      email: 'alice-gap@trustvault.test',
      password: 'StrongPassword!123',
    });

    await owner.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', owner.csrfToken)
      .attach('file', createSamplePdfBuffer('Doc 1'), {
        filename: 'doc1.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);

    await owner.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', owner.csrfToken)
      .attach('file', createSamplePdfBuffer('Doc 2'), {
        filename: 'doc2.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);

    // Delete middle record #2 directly in MongoDB
    await mongoose.connection.db!.collection('auditlogs').deleteOne({ sequenceNumber: 2 });

    const report = await verifyAuditChain();
    expect(report.valid).toBe(false);
    expect(report.failedSequenceNumber).toBe(2);
    expect(report.failureReason).toMatch(/sequence/i);
  });

  it('serializes concurrent audit writes cleanly without duplicate sequence numbers or broken chains', async () => {
    const user = await User.create({
      fullName: 'Concurrent User',
      email: 'concurrent@trustvault.test',
      passwordHash: 'hash-placeholder',
      role: 'USER',
      isActive: true,
    });

    await Promise.all(
      Array.from({ length: 12 }, (_, idx) =>
        recordAuditEvent({
          actorId: user._id,
          action: 'LOGIN',
          metadata: { worker: idx },
        })
      )
    );

    const allLogs = await AuditLog.find({}).sort({ sequenceNumber: 1 });
    expect(allLogs).toHaveLength(12);
    expect(allLogs.map((l) => l.sequenceNumber)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ]);

    const verification = await verifyAuditChain();
    expect(verification.valid).toBe(true);
    expect(verification.totalEvents).toBe(12);
  });

  it('rolls back protected operations completely if audit write fails (upload, share, revoke)', async () => {
    const owner = await registerAndAuthAgent(app, {
      fullName: 'Rollback Owner',
      email: 'rollback-owner@trustvault.test',
      password: 'StrongPassword!123',
    });
    await registerAndAuthAgent(app, {
      fullName: 'Rollback Peer',
      email: 'rollback-peer@trustvault.test',
      password: 'StrongPassword!123',
    });

    // 1. Fail AuditLog.create during UPLOAD -> Document must NOT exist and storage must be cleaned
    const createSpy = vi
      .spyOn(AuditLog, 'create')
      .mockRejectedValueOnce(new Error('Simulated audit store outage'));

    await owner.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', owner.csrfToken)
      .attach('file', createSamplePdfBuffer('Should Rollback'), {
        filename: 'rollback.pdf',
        contentType: 'application/pdf',
      })
      .expect(500);

    expect(await DocumentModel.countDocuments({})).toBe(0);
    expect(storage.objectCount()).toBe(0);
    createSpy.mockRestore();

    // Now upload succeeds cleanly
    const okUpload = await owner.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', owner.csrfToken)
      .attach('file', createSamplePdfBuffer('Committed'), {
        filename: 'committed.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    const docId = okUpload.body.data.document.id as string;

    // 2. Fail AuditLog.create during SHARE -> Share must NOT persist
    const shareFailSpy = vi
      .spyOn(AuditLog, 'create')
      .mockRejectedValueOnce(new Error('Simulated audit store outage'));

    await owner.agent
      .post('/api/shares')
      .set('X-CSRF-Token', owner.csrfToken)
      .send({
        documentId: docId,
        recipientEmail: 'rollback-peer@trustvault.test',
        permission: 'VIEW',
      })
      .expect(500);

    expect(await DocumentShare.countDocuments({})).toBe(0);
    shareFailSpy.mockRestore();

    // Create valid share
    const okShare = await owner.agent
      .post('/api/shares')
      .set('X-CSRF-Token', owner.csrfToken)
      .send({
        documentId: docId,
        recipientEmail: 'rollback-peer@trustvault.test',
        permission: 'DOWNLOAD',
      })
      .expect(201);
    const shareId = okShare.body.data.share.id as string;

    // 3. Fail AuditLog.create during REVOKE -> Share must remain ACTIVE
    const revokeFailSpy = vi
      .spyOn(AuditLog, 'create')
      .mockRejectedValueOnce(new Error('Simulated audit store outage'));

    await owner.agent
      .delete(`/api/shares/${shareId}`)
      .set('X-CSRF-Token', owner.csrfToken)
      .expect(500);

    const shareAfterFail = await DocumentShare.findById(shareId);
    expect(shareAfterFail?.status).toBe('ACTIVE');
    revokeFailSpy.mockRestore();
  });
});
