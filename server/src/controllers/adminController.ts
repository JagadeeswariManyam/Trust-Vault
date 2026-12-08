import { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { AuditLog } from '../models/AuditLog.js';
import { DocumentModel } from '../models/Document.js';
import { DocumentShare } from '../models/DocumentShare.js';
import { User } from '../models/User.js';
import { serializeAuditLog } from './auditController.js';

export async function listAllUsers(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const users = await User.find({})
      .select('_id fullName email role isActive createdAt updatedAt')
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      success: true,
      data: {
        users: users.map((u) => ({
          id: u._id.toString(),
          fullName: u.fullName,
          email: u.email,
          role: u.role,
          isActive: u.isActive,
          createdAt: u.createdAt,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function listAllDocuments(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const docs = await DocumentModel.find({})
      .populate<{
        ownerId: { _id: mongoose.Types.ObjectId; fullName: string; email: string } | null;
      }>('ownerId', '_id fullName email')
      .sort({ createdAt: -1 })
      .lean();

    const activeShareCounts = await DocumentShare.aggregate<{
      _id: mongoose.Types.ObjectId;
      count: number;
    }>([
      { $match: { status: 'ACTIVE' } },
      { $group: { _id: '$documentId', count: { $sum: 1 } } },
    ]);

    const countMap = new Map<string, number>();
    for (const c of activeShareCounts) {
      countMap.set(c._id.toString(), c.count);
    }

    res.status(200).json({
      success: true,
      data: {
        documents: docs.map((d) => ({
          id: d._id.toString(),
          originalFilename: d.originalFilename,
          mimeType: d.mimeType,
          extension: d.extension,
          sizeBytes: d.sizeBytes,
          checksumSha256: d.checksumSha256,
          isDeleted: d.isDeleted,
          deletedAt: d.deletedAt,
          activeShareCount: countMap.get(d._id.toString()) ?? 0,
          createdAt: d.createdAt,
          owner: d.ownerId
            ? {
                id: d.ownerId._id.toString(),
                fullName: d.ownerId.fullName,
                email: d.ownerId.email,
              }
            : null,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function listGlobalAuditLogs(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = (res.locals.validatedQuery ?? { page: 1, limit: 25 }) as {
      documentId?: string;
      action?: string;
      from?: string;
      to?: string;
      page: number;
      limit: number;
    };

    const filter: Record<string, unknown> = {};
    if (query.documentId) {
      filter.documentId = new mongoose.Types.ObjectId(query.documentId);
    }
    if (query.action) {
      filter.action = query.action;
    }
    if (query.from || query.to) {
      const range: Record<string, Date> = {};
      if (query.from) {
        const d = new Date(query.from);
        if (!Number.isNaN(d.getTime())) range.$gte = d;
      }
      if (query.to) {
        const d = new Date(query.to);
        if (!Number.isNaN(d.getTime())) {
          if (/^\d{4}-\d{2}-\d{2}$/.test(query.to)) d.setUTCHours(23, 59, 59, 999);
          range.$lte = d;
        }
      }
      if (Object.keys(range).length > 0) filter.timestamp = range;
    }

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
