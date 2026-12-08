import { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { DocumentModel, IDocument } from '../models/Document.js';
import { DocumentShare } from '../models/DocumentShare.js';
import { recordAuditEvent, runAuditTransaction } from '../services/auditService.js';
import { authorizeDocumentAccess } from '../services/authorizationService.js';
import { generateStorageKey, StorageProvider } from '../services/storageService.js';
import { sha256Hex } from '../utils/canonicalJson.js';
import {
  BadRequestError,
  NotFoundError,
  UnsupportedMediaTypeError,
} from '../utils/errors.js';
import { isPreviewableMime, validateUploadedFile } from '../utils/fileValidation.js';
import { uploadMetadataSchema } from '../validators/documentValidators.js';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getRequestContext(req: Request): { ip?: string; userAgent?: string } {
  return {
    ip: req.ip,
    userAgent: req.get('user-agent'),
  };
}

function serializeDocument(doc: IDocument, activeShareCount = 0) {
  return {
    id: doc._id.toString(),
    ownerId: doc.ownerId.toString(),
    originalFilename: doc.originalFilename,
    mimeType: doc.mimeType,
    extension: doc.extension,
    sizeBytes: doc.sizeBytes,
    checksumSha256: doc.checksumSha256,
    description: doc.description,
    previewable: isPreviewableMime(doc.mimeType),
    activeShareCount,
    sharingStatus: activeShareCount > 0 ? 'SHARED' : 'PRIVATE',
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export function createDocumentController(storageProvider: StorageProvider) {
  async function uploadDocument(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    let uploadedKey: string | null = null;
    try {
      const file = req.file;
      if (!file) {
        throw new BadRequestError('A valid file upload is required', 'FILE_REQUIRED');
      }

      const bodyParsed = uploadMetadataSchema.safeParse(req.body ?? {});
      if (!bodyParsed.success) {
        throw new BadRequestError(
          'Invalid document metadata',
          'VALIDATION_ERROR',
          bodyParsed.error.issues
        );
      }

      const validated = validateUploadedFile(
        file.originalname,
        file.mimetype,
        file.buffer
      );
      const checksumSha256 = sha256Hex(file.buffer);
      const storageKey = generateStorageKey(validated.extension);

      await storageProvider.uploadObject(storageKey, file.buffer, validated.mimeType);
      uploadedKey = storageKey;

      const reqCtx = getRequestContext(req);

      const { result: createdDoc } = await runAuditTransaction(async (session) => {
        const docId = new mongoose.Types.ObjectId();
        const [doc] = await DocumentModel.create(
          [
            {
              _id: docId,
              ownerId: req.currentUser!._id,
              originalFilename: validated.sanitizedFilename,
              storageKey,
              mimeType: validated.mimeType,
              extension: validated.extension,
              sizeBytes: file.buffer.length,
              checksumSha256,
              description: bodyParsed.data.description,
              isDeleted: false,
              deletedAt: null,
              deletedBy: null,
            },
          ],
          { session }
        );

        return {
          result: doc,
          audit: {
            actorId: req.currentUser!._id,
            action: 'UPLOAD' as const,
            documentId: doc._id,
            metadata: {
              filename: doc.originalFilename,
              mimeType: doc.mimeType,
              sizeBytes: doc.sizeBytes,
              checksumSha256,
              ...reqCtx,
            },
          },
        };
      });

      res.status(201).json({
        success: true,
        data: {
          document: serializeDocument(createdDoc, 0),
        },
      });
    } catch (err) {
      if (uploadedKey) {
        await storageProvider.deleteObject(uploadedKey).catch(() => {});
      }
      next(err);
    }
  }

  async function listOwnedDocuments(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const from = typeof req.query.from === 'string' ? req.query.from : '';
      const to = typeof req.query.to === 'string' ? req.query.to : '';

      const filter: Record<string, unknown> = {
        ownerId: req.currentUser!._id,
        isDeleted: false,
      };

      if (search) {
        filter.originalFilename = new RegExp(escapeRegex(search), 'i');
      }

      if (from || to) {
        const createdAtFilter: Record<string, Date> = {};
        if (from) {
          const fromDate = new Date(from);
          if (!Number.isNaN(fromDate.getTime())) createdAtFilter.$gte = fromDate;
        }
        if (to) {
          const toDate = new Date(to);
          if (!Number.isNaN(toDate.getTime())) {
            // Include the entire end day when YYYY-MM-DD is supplied
            if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
              toDate.setUTCHours(23, 59, 59, 999);
            }
            createdAtFilter.$lte = toDate;
          }
        }
        if (Object.keys(createdAtFilter).length > 0) {
          filter.createdAt = createdAtFilter;
        }
      }

      const docs = await DocumentModel.find(filter).sort({ createdAt: -1 });
      const docIds = docs.map((d) => d._id);

      const shareCounts = await DocumentShare.aggregate<{
        _id: mongoose.Types.ObjectId;
        count: number;
      }>([
        {
          $match: {
            documentId: { $in: docIds },
            status: 'ACTIVE',
          },
        },
        {
          $group: {
            _id: '$documentId',
            count: { $sum: 1 },
          },
        },
      ]);

      const countMap = new Map<string, number>();
      for (const item of shareCounts) {
        countMap.set(item._id.toString(), item.count);
      }

      res.status(200).json({
        success: true,
        data: {
          documents: docs.map((doc) =>
            serializeDocument(doc, countMap.get(doc._id.toString()) ?? 0)
          ),
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async function listSharedWithMe(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const shares = await DocumentShare.find({
        recipientId: req.currentUser!._id,
        status: 'ACTIVE',
      })
        .populate<{
          documentId: IDocument | null;
          ownerId: { _id: mongoose.Types.ObjectId; fullName: string; email: string } | null;
        }>([
          { path: 'documentId' },
          { path: 'ownerId', select: '_id fullName email' },
        ])
        .sort({ grantedAt: -1 });

      const documents = shares
        .filter((share) => share.documentId && !share.documentId.isDeleted)
        .map((share) => {
          const doc = share.documentId!;
          return {
            shareId: share._id.toString(),
            documentId: doc._id.toString(),
            originalFilename: doc.originalFilename,
            mimeType: doc.mimeType,
            extension: doc.extension,
            sizeBytes: doc.sizeBytes,
            checksumSha256: doc.checksumSha256,
            description: doc.description,
            previewable: isPreviewableMime(doc.mimeType),
            permission: share.permission,
            grantedAt: share.grantedAt,
            createdAt: doc.createdAt,
            owner: share.ownerId
              ? {
                  id: share.ownerId._id.toString(),
                  fullName: share.ownerId.fullName,
                  email: share.ownerId.email,
                }
              : null,
          };
        });

      res.status(200).json({
        success: true,
        data: { documents },
      });
    } catch (err) {
      next(err);
    }
  }

  async function getDocumentMetadata(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const reqCtx = getRequestContext(req);
      const authz = await authorizeDocumentAccess({
        actor: req.currentUser,
        documentId: req.params.id,
        action: 'METADATA',
        requestContext: reqCtx,
      });

      let activeShareCount = 0;
      if (authz.accessType === 'OWNER' || authz.accessType === 'ADMIN') {
        activeShareCount = await DocumentShare.countDocuments({
          documentId: authz.document._id,
          status: 'ACTIVE',
        });
      }

      res.status(200).json({
        success: true,
        data: {
          document: {
            ...serializeDocument(authz.document, activeShareCount),
            effectivePermission: authz.effectivePermission,
          },
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async function viewDocument(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const reqCtx = getRequestContext(req);
      const authz = await authorizeDocumentAccess({
        actor: req.currentUser,
        documentId: req.params.id,
        action: 'VIEW',
        requestContext: reqCtx,
      });

      const doc = authz.document;
      if (!isPreviewableMime(doc.mimeType)) {
        throw new UnsupportedMediaTypeError(
          `Inline preview is not supported for ${doc.extension} files. DOWNLOAD permission is required to download this file.`,
          'PREVIEW_UNSUPPORTED'
        );
      }

      const fileBuffer = await storageProvider.downloadObject(doc.storageKey);

      await recordAuditEvent({
        actorId: req.currentUser!._id,
        action: 'VIEW',
        documentId: doc._id,
        metadata: {
          filename: doc.originalFilename,
          accessType: authz.accessType,
          effectivePermission: authz.effectivePermission,
          ...reqCtx,
        },
      });

      const isTextBased =
        doc.mimeType === 'text/plain' ||
        doc.mimeType === 'text/csv' ||
        doc.mimeType === 'text/markdown';

      const contentType = isTextBased
        ? 'text/plain; charset=utf-8'
        : doc.mimeType === 'application/json'
          ? 'application/json; charset=utf-8'
          : doc.mimeType;

      res.setHeader('Content-Type', contentType);
      res.setHeader(
        'Content-Disposition',
        `inline; filename="${doc.originalFilename}"; filename*=UTF-8''${encodeURIComponent(doc.originalFilename)}`
      );
      res.setHeader('Content-Length', fileBuffer.length.toString());
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');

      res.status(200).send(fileBuffer);
    } catch (err) {
      next(err);
    }
  }

  async function downloadDocument(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const reqCtx = getRequestContext(req);
      const authz = await authorizeDocumentAccess({
        actor: req.currentUser,
        documentId: req.params.id,
        action: 'DOWNLOAD',
        requestContext: reqCtx,
      });

      const doc = authz.document;
      const fileBuffer = await storageProvider.downloadObject(doc.storageKey);

      await recordAuditEvent({
        actorId: req.currentUser!._id,
        action: 'DOWNLOAD',
        documentId: doc._id,
        metadata: {
          filename: doc.originalFilename,
          accessType: authz.accessType,
          effectivePermission: authz.effectivePermission,
          ...reqCtx,
        },
      });

      res.setHeader('Content-Type', doc.mimeType);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${doc.originalFilename}"; filename*=UTF-8''${encodeURIComponent(doc.originalFilename)}`
      );
      res.setHeader('Content-Length', fileBuffer.length.toString());
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');

      res.status(200).send(fileBuffer);
    } catch (err) {
      next(err);
    }
  }

  async function deleteDocument(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const reqCtx = getRequestContext(req);
      const authz = await authorizeDocumentAccess({
        actor: req.currentUser,
        documentId: req.params.id,
        action: 'DELETE',
        requestContext: reqCtx,
      });

      const storageKeyToDelete = authz.document.storageKey;

      await runAuditTransaction(async (session) => {
        const now = new Date();
        const updatedDoc = await DocumentModel.findOneAndUpdate(
          { _id: authz.document._id, isDeleted: false },
          {
            $set: {
              isDeleted: true,
              deletedAt: now,
              deletedBy: req.currentUser!._id,
            },
          },
          { session, new: true }
        );

        if (!updatedDoc) {
          throw new NotFoundError('Document not found', 'DOCUMENT_NOT_FOUND');
        }

        await DocumentShare.updateMany(
          { documentId: authz.document._id, status: 'ACTIVE' },
          {
            $set: {
              status: 'REVOKED',
              revokedAt: now,
              revokedBy: req.currentUser!._id,
            },
          },
          { session }
        );

        return {
          result: updatedDoc,
          audit: {
            actorId: req.currentUser!._id,
            action: 'DELETE' as const,
            documentId: updatedDoc._id,
            metadata: {
              filename: updatedDoc.originalFilename,
              accessType: authz.accessType,
              ...reqCtx,
            },
          },
        };
      });

      await storageProvider.deleteObject(storageKeyToDelete).catch((err) => {
        if (process.env.NODE_ENV !== 'test') {
          console.error('[TrustVault] Warning: failed to remove object after DB delete:', err);
        }
      });

      res.status(200).json({
        success: true,
        data: { message: 'Document deleted and all active shares revoked' },
      });
    } catch (err) {
      next(err);
    }
  }

  return {
    uploadDocument,
    listOwnedDocuments,
    listSharedWithMe,
    getDocumentMetadata,
    viewDocument,
    downloadDocument,
    deleteDocument,
  };
}
