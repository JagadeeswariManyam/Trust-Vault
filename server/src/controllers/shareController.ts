import { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { DocumentShare, IDocumentShare, SharePermission } from '../models/DocumentShare.js';
import { User } from '../models/User.js';
import { runAuditTransaction } from '../services/auditService.js';
import { authorizeDocumentAccess } from '../services/authorizationService.js';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors.js';

function getRequestContext(req: Request): { ip?: string; userAgent?: string } {
  return {
    ip: req.ip,
    userAgent: req.get('user-agent'),
  };
}

interface PopulatedShareUser {
  _id: mongoose.Types.ObjectId;
  fullName: string;
  email: string;
}

function serializeShare(
  share: IDocumentShare,
  recipient?: PopulatedShareUser | null
) {
  return {
    id: share._id.toString(),
    documentId: share.documentId.toString(),
    ownerId: share.ownerId.toString(),
    recipientId:
      recipient?._id.toString() ?? share.recipientId.toString(),
    recipient: recipient
      ? {
          id: recipient._id.toString(),
          fullName: recipient.fullName,
          email: recipient.email,
        }
      : undefined,
    permission: share.permission,
    status: share.status,
    grantedBy: share.grantedBy.toString(),
    grantedAt: share.grantedAt,
    revokedBy: share.revokedBy ? share.revokedBy.toString() : null,
    revokedAt: share.revokedAt,
  };
}

export async function grantShare(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const reqCtx = getRequestContext(req);
    const { documentId, recipientEmail, permission } = req.body as {
      documentId: string;
      recipientEmail: string;
      permission: SharePermission;
    };

    const authz = await authorizeDocumentAccess({
      actor: req.currentUser,
      documentId,
      action: 'SHARE',
      requestContext: reqCtx,
    });

    const recipient = await User.findOne({ email: recipientEmail, isActive: true });
    if (!recipient) {
      throw new NotFoundError(
        'No active registered user found with that email address',
        'RECIPIENT_NOT_FOUND'
      );
    }

    if (
      recipient._id.equals(authz.document.ownerId) ||
      recipient._id.equals(req.currentUser!._id)
    ) {
      throw new BadRequestError(
        'Cannot share a document with yourself or the document owner',
        'SELF_SHARE_NOT_ALLOWED'
      );
    }

    const { result: createdShare } = await runAuditTransaction(async (session) => {
      const existingActive = await DocumentShare.findOne({
        documentId: authz.document._id,
        recipientId: recipient._id,
        status: 'ACTIVE',
      }).session(session);

      if (existingActive) {
        throw new ConflictError(
          'This recipient already has active access to this document',
          'DUPLICATE_ACTIVE_SHARE'
        );
      }

      const [share] = await DocumentShare.create(
        [
          {
            documentId: authz.document._id,
            ownerId: authz.document.ownerId,
            recipientId: recipient._id,
            permission,
            status: 'ACTIVE',
            grantedBy: req.currentUser!._id,
            grantedAt: new Date(),
            revokedBy: null,
            revokedAt: null,
          },
        ],
        { session }
      );

      return {
        result: share,
        audit: {
          actorId: req.currentUser!._id,
          action: 'SHARE' as const,
          documentId: authz.document._id,
          targetUserId: recipient._id,
          metadata: {
            shareId: share._id.toString(),
            permission,
            recipientEmail: recipient.email,
            filename: authz.document.originalFilename,
            ...reqCtx,
          },
        },
      };
    });

    res.status(201).json({
      success: true,
      data: {
        share: serializeShare(createdShare, {
          _id: recipient._id,
          fullName: recipient.fullName,
          email: recipient.email,
        }),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function listDocumentShares(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const reqCtx = getRequestContext(req);
    const authz = await authorizeDocumentAccess({
      actor: req.currentUser,
      documentId: req.params.documentId,
      action: 'SHARE',
      requestContext: reqCtx,
    });

    const shares = await DocumentShare.find({ documentId: authz.document._id })
      .populate<{ recipientId: PopulatedShareUser }>('recipientId', '_id fullName email')
      .sort({ grantedAt: -1 });

    res.status(200).json({
      success: true,
      data: {
        shares: shares.map((share) => {
          const recipient = share.recipientId as unknown as PopulatedShareUser;
          return {
            id: share._id.toString(),
            documentId: share.documentId.toString(),
            ownerId: share.ownerId.toString(),
            recipientId: recipient?._id?.toString() ?? '',
            recipient: recipient
              ? {
                  id: recipient._id.toString(),
                  fullName: recipient.fullName,
                  email: recipient.email,
                }
              : null,
            permission: share.permission,
            status: share.status,
            grantedBy: share.grantedBy.toString(),
            grantedAt: share.grantedAt,
            revokedBy: share.revokedBy ? share.revokedBy.toString() : null,
            revokedAt: share.revokedAt,
          };
        }),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateSharePermission(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const reqCtx = getRequestContext(req);
    const { shareId } = req.params;
    const { permission } = req.body as { permission: SharePermission };

    if (!mongoose.isValidObjectId(shareId)) {
      throw new BadRequestError('Invalid share identifier', 'INVALID_SHARE_ID');
    }

    const share = await DocumentShare.findById(shareId);
    if (!share) {
      throw new NotFoundError('Share record not found', 'SHARE_NOT_FOUND');
    }

    const authz = await authorizeDocumentAccess({
      actor: req.currentUser,
      documentId: share.documentId,
      action: 'CHANGE_PERMISSION',
      requestContext: reqCtx,
    });

    const { result: updatedShare } = await runAuditTransaction(async (session) => {
      const liveShare = await DocumentShare.findById(shareId).session(session);
      if (!liveShare) {
        throw new NotFoundError('Share record not found', 'SHARE_NOT_FOUND');
      }
      if (liveShare.status !== 'ACTIVE') {
        throw new BadRequestError(
          'Cannot modify permission of a revoked share',
          'SHARE_REVOKED'
        );
      }
      if (liveShare.permission === permission) {
        throw new BadRequestError(
          `Recipient already has ${permission} permission`,
          'PERMISSION_UNCHANGED'
        );
      }

      const previousPermission = liveShare.permission;
      liveShare.permission = permission;
      await liveShare.save({ session });

      return {
        result: liveShare,
        audit: {
          actorId: req.currentUser!._id,
          action: 'PERMISSION_CHANGE' as const,
          documentId: authz.document._id,
          targetUserId: liveShare.recipientId,
          metadata: {
            shareId: liveShare._id.toString(),
            previousPermission,
            newPermission: permission,
            filename: authz.document.originalFilename,
            ...reqCtx,
          },
        },
      };
    });

    const populated = await User.findById(updatedShare.recipientId).select(
      '_id fullName email'
    );

    res.status(200).json({
      success: true,
      data: {
        share: serializeShare(updatedShare, populated),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function revokeShare(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const reqCtx = getRequestContext(req);
    const { shareId } = req.params;

    if (!mongoose.isValidObjectId(shareId)) {
      throw new BadRequestError('Invalid share identifier', 'INVALID_SHARE_ID');
    }

    const share = await DocumentShare.findById(shareId);
    if (!share) {
      throw new NotFoundError('Share record not found', 'SHARE_NOT_FOUND');
    }

    const authz = await authorizeDocumentAccess({
      actor: req.currentUser,
      documentId: share.documentId,
      action: 'REVOKE',
      requestContext: reqCtx,
    });

    const { result: revokedShare } = await runAuditTransaction(async (session) => {
      const updated = await DocumentShare.findOneAndUpdate(
        { _id: share._id, status: 'ACTIVE' },
        {
          $set: {
            status: 'REVOKED',
            revokedAt: new Date(),
            revokedBy: req.currentUser!._id,
          },
        },
        { session, new: true }
      );

      if (!updated) {
        throw new BadRequestError('Share access is already revoked', 'ALREADY_REVOKED');
      }

      return {
        result: updated,
        audit: {
          actorId: req.currentUser!._id,
          action: 'REVOKE' as const,
          documentId: authz.document._id,
          targetUserId: updated.recipientId,
          metadata: {
            shareId: updated._id.toString(),
            previousPermission: updated.permission,
            filename: authz.document.originalFilename,
            ...reqCtx,
          },
        },
      };
    });

    const populated = await User.findById(revokedShare.recipientId).select(
      '_id fullName email'
    );

    res.status(200).json({
      success: true,
      data: {
        share: serializeShare(revokedShare, populated),
      },
    });
  } catch (err) {
    next(err);
  }
}
