import { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { AuditLog } from '../models/AuditLog.js';
import { DocumentModel } from '../models/Document.js';
import { recordAuditEvent, verifyAuditChain } from '../services/auditService.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors.js';

interface ValidatedAuditQuery {
  documentId?: string;
  action?: string;
  from?: string;
  to?: string;
  page: number;
  limit: number;
}

function buildDateFilter(from?: string, to?: string): Record<string, Date> | undefined {
  if (!from && !to) return undefined;
  const range: Record<string, Date> = {};
  if (from) {
    const d = new Date(from);
    if (!Number.isNaN(d.getTime())) range.$gte = d;
  }
  if (to) {
    const d = new Date(to);
    if (!Number.isNaN(d.getTime())) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
        d.setUTCHours(23, 59, 59, 999);
      }
      range.$lte = d;
    }
  }
  return Object.keys(range).length > 0 ? range : undefined;
}

interface PopulatedUserRef {
  _id: mongoose.Types.ObjectId;
  fullName: string;
  email: string;
}

interface PopulatedDocRef {
  _id: mongoose.Types.ObjectId;
  originalFilename: string;
  isDeleted: boolean;
}

export function serializeAuditLog(log: {
  _id: mongoose.Types.ObjectId;
  eventId: string;
  sequenceNumber: number;
  actorId: PopulatedUserRef | mongoose.Types.ObjectId | null;
  action: string;
  documentId: PopulatedDocRef | mongoose.Types.ObjectId | null;
  targetUserId: PopulatedUserRef | mongoose.Types.ObjectId | null;
  timestamp: Date;
  timestampIso: string;
  previousHash: string;
  eventHash: string;
  metadata?: Record<string, unknown>;
}) {
  const actorPop =
    log.actorId && typeof log.actorId === 'object' && 'email' in log.actorId
      ? (log.actorId as PopulatedUserRef)
      : null;
  const docPop =
    log.documentId && typeof log.documentId === 'object' && 'originalFilename' in log.documentId
      ? (log.documentId as PopulatedDocRef)
      : null;
  const targetPop =
    log.targetUserId && typeof log.targetUserId === 'object' && 'email' in log.targetUserId
      ? (log.targetUserId as PopulatedUserRef)
      : null;

  return {
    id: log._id.toString(),
    eventId: log.eventId,
    sequenceNumber: log.sequenceNumber,
    action: log.action,
    actor: actorPop
      ? {
          id: actorPop._id.toString(),
          fullName: actorPop.fullName,
          email: actorPop.email,
        }
      : null,
    document: docPop
      ? {
          id: docPop._id.toString(),
          originalFilename: docPop.originalFilename,
          isDeleted: docPop.isDeleted,
        }
      : null,
    targetUser: targetPop
      ? {
          id: targetPop._id.toString(),
          fullName: targetPop.fullName,
          email: targetPop.email,
        }
      : null,
    timestamp: log.timestamp,
    timestampIso: log.timestampIso,
    previousHash: log.previousHash,
    eventHash: log.eventHash,
    metadata: log.metadata ?? {},
  };
}

export async function getDocumentAuditLogs(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { documentId } = req.params;
    if (!mongoose.isValidObjectId(documentId)) {
      throw new BadRequestError('Malformed document identifier', 'INVALID_DOCUMENT_ID');
    }

    // Allow owners (even after soft deletion) and admins to read a document's audit trail;
    // reject everyone else with 403 Forbidden and record ACCESS_DENIED.
    const doc = await DocumentModel.findById(documentId);
    if (!doc) {
      throw new NotFoundError('Document not found', 'DOCUMENT_NOT_FOUND');
    }

    const actor = req.currentUser!;
    const isOwner = doc.ownerId.equals(actor._id);
    const isAdmin = actor.role === 'ADMIN';

    if (!isOwner && !isAdmin) {
      await recordAuditEvent({
        actorId: actor._id,
        action: 'ACCESS_DENIED',
        documentId: doc._id,
        metadata: {
          attemptedAction: 'AUDIT_READ',
          reason: 'OWNER_ONLY_AUDIT_READ',
          ip: req.ip ?? null,
          userAgent: req.get('user-agent') ?? null,
        },
      }).catch(() => {});

      throw new ForbiddenError(
        'Access denied: only the document owner or an authorized administrator can view this audit trail'
      );
    }

    const query = (res.locals.validatedQuery ?? { page: 1, limit: 20 }) as ValidatedAuditQuery;
    const filter: Record<string, unknown> = { documentId: doc._id };

    if (query.action) filter.action = query.action;
    const dateFilter = buildDateFilter(query.from, query.to);
    if (dateFilter) filter.timestamp = dateFilter;

    const skip = (query.page - 1) * query.limit;
    const [logs, total] = await Promise.all([
      AuditLog.find(filter)
        .populate('actorId', '_id fullName email')
        .populate('documentId', '_id originalFilename isDeleted')
        .populate('targetUserId', '_id fullName email')
        .sort({ sequenceNumber: -1 })
        .skip(skip)
        .limit(query.limit)
        .lean(),
      AuditLog.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      data: {
        logs: logs.map((l) => serializeAuditLog(l as never)),
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.limit)),
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getMyAuditLogs(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = req.currentUser!;
    const query = (res.locals.validatedQuery ?? { page: 1, limit: 20 }) as ValidatedAuditQuery;

    // Find all documents owned by this user (including soft-deleted so history remains complete)
    const ownedDocs = await DocumentModel.find({ ownerId: actor._id }).select('_id').lean();
    const ownedDocIds = ownedDocs.map((d) => d._id);

    const filter: Record<string, unknown> = {};

    if (query.documentId) {
      const targetDoc = await DocumentModel.findById(query.documentId);
      if (!targetDoc) {
        throw new NotFoundError('Document not found', 'DOCUMENT_NOT_FOUND');
      }
      if (!targetDoc.ownerId.equals(actor._id) && actor.role !== 'ADMIN') {
        throw new ForbiddenError(
          'Access denied: you can only filter audit logs for documents you own'
        );
      }
      filter.documentId = targetDoc._id;
    } else if (actor.role === 'ADMIN') {
      // Admin sees all logs if viewing unfiltered view, or their scoped endpoint
      // Keep /my-documents strictly user-scoped unless admin hits /api/admin/audit
      filter.$or = [
        { documentId: { $in: ownedDocIds } },
        {
          actorId: actor._id,
          action: { $in: ['REGISTER', 'LOGIN', 'LOGOUT', 'LOGIN_FAILED'] },
        },
      ];
    } else {
      filter.$or = [
        { documentId: { $in: ownedDocIds } },
        {
          actorId: actor._id,
          action: { $in: ['REGISTER', 'LOGIN', 'LOGOUT', 'LOGIN_FAILED'] },
        },
      ];
    }

    if (query.action) filter.action = query.action;
    const dateFilter = buildDateFilter(query.from, query.to);
    if (dateFilter) filter.timestamp = dateFilter;

    const skip = (query.page - 1) * query.limit;
    const [logs, total] = await Promise.all([
      AuditLog.find(filter)
        .populate('actorId', '_id fullName email')
        .populate('documentId', '_id originalFilename isDeleted')
        .populate('targetUserId', '_id fullName email')
        .sort({ sequenceNumber: -1 })
        .skip(skip)
        .limit(query.limit)
        .lean(),
      AuditLog.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      data: {
        logs: logs.map((l) => serializeAuditLog(l as never)),
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.limit)),
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function verifyIntegrity(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const verification = await verifyAuditChain();
    res.status(200).json({
      success: true,
      data: { verification },
    });
  } catch (err) {
    next(err);
  }
}
