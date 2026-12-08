import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  AUDIT_HEAD_ID,
  AuditHead,
  GENESIS_PREVIOUS_HASH,
} from '../models/AuditHead.js';
import { AuditAction, AuditLog, IAuditLog } from '../models/AuditLog.js';
import { canonicalize, sha256Hex } from '../utils/canonicalJson.js';

export interface AuditEventInput {
  actorId: mongoose.Types.ObjectId | string | null;
  action: AuditAction;
  documentId?: mongoose.Types.ObjectId | string | null;
  targetUserId?: mongoose.Types.ObjectId | string | null;
  metadata?: Record<string, unknown>;
}

export interface AuditVerificationResult {
  valid: boolean;
  totalEvents: number;
  headSequenceNumber: number;
  headEventHash: string;
  verifiedAt: string;
  failureReason?: string;
  failedSequenceNumber?: number;
}

class AuditConcurrencyConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuditConcurrencyConflictError';
  }
}

const MAX_TX_RETRIES = 25;

function toObjectIdOrNull(
  value?: mongoose.Types.ObjectId | string | null
): mongoose.Types.ObjectId | null {
  if (!value) return null;
  if (value instanceof mongoose.Types.ObjectId) return value;
  return new mongoose.Types.ObjectId(value);
}

export function computeAuditEventHash(
  previousHash: string,
  payload: {
    eventId: string;
    sequenceNumber: number;
    actorId: mongoose.Types.ObjectId | string | null;
    action: AuditAction;
    documentId: mongoose.Types.ObjectId | string | null;
    targetUserId: mongoose.Types.ObjectId | string | null;
    timestampIso: string;
    metadata?: Record<string, unknown>;
  }
): string {
  const canonicalPayload = canonicalize({
    eventId: payload.eventId,
    sequenceNumber: payload.sequenceNumber,
    actorId: payload.actorId ? payload.actorId.toString() : null,
    action: payload.action,
    documentId: payload.documentId ? payload.documentId.toString() : null,
    targetUserId: payload.targetUserId ? payload.targetUserId.toString() : null,
    timestampIso: payload.timestampIso,
    metadata: payload.metadata ?? {},
  });
  return sha256Hex(`${previousHash}:${canonicalPayload}`);
}

function timingSafeHexEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

function isRetryableTransactionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  if (err instanceof AuditConcurrencyConflictError) return true;

  const mongoErr = err as {
    code?: number;
    hasErrorLabel?: (label: string) => boolean;
    errorLabels?: string[];
  };

  if (typeof mongoErr.hasErrorLabel === 'function') {
    if (
      mongoErr.hasErrorLabel('TransientTransactionError') ||
      mongoErr.hasErrorLabel('UnknownTransactionCommitResult')
    ) {
      return true;
    }
  }

  if (Array.isArray(mongoErr.errorLabels)) {
    if (
      mongoErr.errorLabels.includes('TransientTransactionError') ||
      mongoErr.errorLabels.includes('UnknownTransactionCommitResult')
    ) {
      return true;
    }
  }

  // WriteConflict (112) or LockTimeout (24)
  return mongoErr.code === 112 || mongoErr.code === 24;
}

async function sleepWithJitter(attempt: number): Promise<void> {
  const baseMs = Math.min(200, 10 * Math.pow(1.4, attempt));
  const jitterMs = Math.floor(Math.random() * 25);
  await new Promise((resolve) => setTimeout(resolve, baseMs + jitterMs));
}

export async function appendAuditEventInSession(
  session: mongoose.ClientSession,
  input: AuditEventInput
): Promise<IAuditLog> {
  const head = await AuditHead.findById(AUDIT_HEAD_ID).session(session);
  const prevSeq = head ? head.lastSequenceNumber : 0;
  const previousHash = head ? head.lastEventHash : GENESIS_PREVIOUS_HASH;

  const sequenceNumber = prevSeq + 1;
  const timestamp = new Date();
  const timestampIso = timestamp.toISOString();
  const eventId = crypto.randomUUID();
  const actorId = toObjectIdOrNull(input.actorId);
  const documentId = toObjectIdOrNull(input.documentId);
  const targetUserId = toObjectIdOrNull(input.targetUserId);
  const metadata = input.metadata ?? {};

  const eventHash = computeAuditEventHash(previousHash, {
    eventId,
    sequenceNumber,
    actorId,
    action: input.action,
    documentId,
    targetUserId,
    timestampIso,
    metadata,
  });

  try {
    if (!head) {
      await AuditHead.create(
        [
          {
            _id: AUDIT_HEAD_ID,
            lastSequenceNumber: sequenceNumber,
            lastEventHash: eventHash,
            updatedAt: timestamp,
          },
        ],
        { session }
      );
    } else {
      const updatedHead = await AuditHead.findOneAndUpdate(
        {
          _id: AUDIT_HEAD_ID,
          lastSequenceNumber: prevSeq,
          lastEventHash: previousHash,
        },
        {
          $set: {
            lastSequenceNumber: sequenceNumber,
            lastEventHash: eventHash,
            updatedAt: timestamp,
          },
        },
        { session, new: true }
      );

      if (!updatedHead) {
        throw new AuditConcurrencyConflictError(
          'AuditHead changed concurrently during transaction'
        );
      }
    }

    const [createdLog] = await AuditLog.create(
      [
        {
          eventId,
          sequenceNumber,
          actorId,
          action: input.action,
          documentId,
          targetUserId,
          timestamp,
          timestampIso,
          previousHash,
          eventHash,
          metadata,
        },
      ],
      { session }
    );

    return createdLog;
  } catch (err) {
    const mongoErr = err as { code?: number };
    if (mongoErr?.code === 11000) {
      throw new AuditConcurrencyConflictError(
        'Concurrent audit sequence/head collision; retrying transaction'
      );
    }
    throw err;
  }
}

export async function runAuditTransaction<T>(
  work: (session: mongoose.ClientSession) => Promise<{ result: T; audit: AuditEventInput }>
): Promise<{ result: T; auditLog: IAuditLog }> {
  let lastError: unknown;

  for (let attempt = 0; attempt < MAX_TX_RETRIES; attempt++) {
    const session = await mongoose.startSession();
    try {
      session.startTransaction({
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' },
      });

      const { result, audit } = await work(session);
      const auditLog = await appendAuditEventInSession(session, audit);

      await session.commitTransaction();
      return { result, auditLog };
    } catch (err) {
      if (session.inTransaction()) {
        await session.abortTransaction();
      }
      lastError = err;

      if (isRetryableTransactionError(err) && attempt < MAX_TX_RETRIES - 1) {
        await sleepWithJitter(attempt);
        continue;
      }
      throw err;
    } finally {
      await session.endSession();
    }
  }

  throw lastError;
}

export async function recordAuditEvent(input: AuditEventInput): Promise<IAuditLog> {
  const { auditLog } = await runAuditTransaction(async () => ({
    result: undefined,
    audit: input,
  }));
  return auditLog;
}

export async function verifyAuditChain(): Promise<AuditVerificationResult> {
  const verifiedAt = new Date().toISOString();
  const head = await AuditHead.findById(AUDIT_HEAD_ID).lean();
  const logs = await AuditLog.find({}).sort({ sequenceNumber: 1 }).lean();

  if (logs.length === 0) {
    if (
      head &&
      (head.lastSequenceNumber !== 0 || head.lastEventHash !== GENESIS_PREVIOUS_HASH)
    ) {
      return {
        valid: false,
        totalEvents: 0,
        headSequenceNumber: head.lastSequenceNumber,
        headEventHash: head.lastEventHash,
        verifiedAt,
        failureReason:
          'AuditHead indicates logged events exist, but AuditLog collection is empty',
        failedSequenceNumber: 1,
      };
    }

    return {
      valid: true,
      totalEvents: 0,
      headSequenceNumber: head?.lastSequenceNumber ?? 0,
      headEventHash: head?.lastEventHash ?? GENESIS_PREVIOUS_HASH,
      verifiedAt,
    };
  }

  for (let i = 0; i < logs.length; i++) {
    const entry = logs[i];
    const expectedSequence = i + 1;

    if (entry.sequenceNumber !== expectedSequence) {
      return {
        valid: false,
        totalEvents: logs.length,
        headSequenceNumber: head?.lastSequenceNumber ?? 0,
        headEventHash: head?.lastEventHash ?? GENESIS_PREVIOUS_HASH,
        verifiedAt,
        failureReason: `Sequence integrity broken: expected sequence #${expectedSequence}, found #${entry.sequenceNumber}`,
        failedSequenceNumber: expectedSequence,
      };
    }

    const expectedPrevHash = i === 0 ? GENESIS_PREVIOUS_HASH : logs[i - 1].eventHash;
    if (!timingSafeHexEquals(entry.previousHash, expectedPrevHash)) {
      return {
        valid: false,
        totalEvents: logs.length,
        headSequenceNumber: head?.lastSequenceNumber ?? 0,
        headEventHash: head?.lastEventHash ?? GENESIS_PREVIOUS_HASH,
        verifiedAt,
        failureReason: `Previous hash mismatch at sequence #${entry.sequenceNumber}`,
        failedSequenceNumber: entry.sequenceNumber,
      };
    }

    if (new Date(entry.timestamp).toISOString() !== entry.timestampIso) {
      return {
        valid: false,
        totalEvents: logs.length,
        headSequenceNumber: head?.lastSequenceNumber ?? 0,
        headEventHash: head?.lastEventHash ?? GENESIS_PREVIOUS_HASH,
        verifiedAt,
        failureReason: `Timestamp tampering detected at sequence #${entry.sequenceNumber}`,
        failedSequenceNumber: entry.sequenceNumber,
      };
    }

    const recomputedHash = computeAuditEventHash(entry.previousHash, {
      eventId: entry.eventId,
      sequenceNumber: entry.sequenceNumber,
      actorId: entry.actorId,
      action: entry.action,
      documentId: entry.documentId,
      targetUserId: entry.targetUserId,
      timestampIso: entry.timestampIso,
      metadata: entry.metadata ?? {},
    });

    if (!timingSafeHexEquals(entry.eventHash, recomputedHash)) {
      return {
        valid: false,
        totalEvents: logs.length,
        headSequenceNumber: head?.lastSequenceNumber ?? 0,
        headEventHash: head?.lastEventHash ?? GENESIS_PREVIOUS_HASH,
        verifiedAt,
        failureReason: `Event hash mismatch (tampered payload) at sequence #${entry.sequenceNumber}`,
        failedSequenceNumber: entry.sequenceNumber,
      };
    }
  }

  const lastEntry = logs[logs.length - 1];
  if (
    !head ||
    head.lastSequenceNumber !== lastEntry.sequenceNumber ||
    !timingSafeHexEquals(head.lastEventHash, lastEntry.eventHash)
  ) {
    return {
      valid: false,
      totalEvents: logs.length,
      headSequenceNumber: head?.lastSequenceNumber ?? 0,
      headEventHash: head?.lastEventHash ?? GENESIS_PREVIOUS_HASH,
      verifiedAt,
      failureReason:
        'AuditHead does not match the latest AuditLog entry (possible tail truncation)',
      failedSequenceNumber: lastEntry.sequenceNumber,
    };
  }

  return {
    valid: true,
    totalEvents: logs.length,
    headSequenceNumber: head.lastSequenceNumber,
    headEventHash: head.lastEventHash,
    verifiedAt,
  };
}
