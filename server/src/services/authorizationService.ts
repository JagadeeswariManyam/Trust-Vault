import mongoose from 'mongoose';
import { DocumentModel, IDocument } from '../models/Document.js';
import { DocumentShare, IDocumentShare, SharePermission } from '../models/DocumentShare.js';
import { IUser } from '../models/User.js';
import { BadRequestError, ForbiddenError, NotFoundError, UnauthorizedError } from '../utils/errors.js';
import { recordAuditEvent } from './auditService.js';

export type DocumentAction =
  | 'VIEW'
  | 'DOWNLOAD'
  | 'METADATA'
  | 'SHARE'
  | 'REVOKE'
  | 'CHANGE_PERMISSION'
  | 'DELETE'
  | 'AUDIT_READ';

export interface AuthorizationResult {
  document: IDocument;
  accessType: 'OWNER' | 'ADMIN' | 'SHARE';
  effectivePermission: 'OWNER' | 'ADMIN' | SharePermission;
  share: IDocumentShare | null;
}

const OWNER_OR_ADMIN_ONLY_ACTIONS = new Set<DocumentAction>([
  'SHARE',
  'REVOKE',
  'CHANGE_PERMISSION',
  'DELETE',
  'AUDIT_READ',
]);

async function logAccessDenied(params: {
  actorId: mongoose.Types.ObjectId;
  documentId: mongoose.Types.ObjectId;
  action: DocumentAction;
  reason: string;
  ip?: string;
  userAgent?: string;
}): Promise<void> {
  try {
    await recordAuditEvent({
      actorId: params.actorId,
      action: 'ACCESS_DENIED',
      documentId: params.documentId,
      metadata: {
        attemptedAction: params.action,
        reason: params.reason,
        ip: params.ip ?? null,
        userAgent: params.userAgent ?? null,
      },
    });
  } catch {
    // Do not mask the 403 Forbidden denial response if secondary logging fails
  }
}

export async function authorizeDocumentAccess(params: {
  actor: IUser | null | undefined;
  documentId: string | mongoose.Types.ObjectId;
  action: DocumentAction;
  session?: mongoose.ClientSession;
  requestContext?: { ip?: string; userAgent?: string };
  logDenied?: boolean;
}): Promise<AuthorizationResult> {
  const { actor, documentId, action, session, requestContext, logDenied = true } = params;

  if (!actor || !actor.isActive) {
    throw new UnauthorizedError('Valid authenticated user session is required');
  }

  const docIdStr = documentId.toString();
  if (!mongoose.isValidObjectId(docIdStr)) {
    throw new BadRequestError('Malformed document identifier', 'INVALID_DOCUMENT_ID');
  }

  const docQuery = DocumentModel.findById(docIdStr);
  if (session) {
    docQuery.session(session);
  }
  const document = await docQuery;

  if (!document || document.isDeleted) {
    throw new NotFoundError('Document not found', 'DOCUMENT_NOT_FOUND');
  }

  // 1. Document owner has full control over their document
  if (document.ownerId.equals(actor._id)) {
    return {
      document,
      accessType: 'OWNER',
      effectivePermission: 'OWNER',
      share: null,
    };
  }

  // 2. Explicit administrative governance policy:
  //    Admins have full governance access for compliance, audit inspection, and incident revocation.
  if (actor.role === 'ADMIN') {
    return {
      document,
      accessType: 'ADMIN',
      effectivePermission: 'ADMIN',
      share: null,
    };
  }

  // 3. Ordinary users can NEVER perform owner-only operations on documents they do not own
  if (OWNER_OR_ADMIN_ONLY_ACTIONS.has(action)) {
    if (logDenied) {
      await logAccessDenied({
        actorId: actor._id,
        documentId: document._id,
        action,
        reason: 'OWNER_ONLY_OPERATION',
        ip: requestContext?.ip,
        userAgent: requestContext?.userAgent,
      });
    }
    throw new ForbiddenError(
      'Access denied: only the document owner or an authorized administrator can perform this action'
    );
  }

  // 4. Live database lookup of active share record (zero caching, instant revocation)
  const shareQuery = DocumentShare.findOne({
    documentId: document._id,
    recipientId: actor._id,
    status: 'ACTIVE',
  });
  if (session) {
    shareQuery.session(session);
  }
  const share = await shareQuery;

  if (!share) {
    if (logDenied) {
      await logAccessDenied({
        actorId: actor._id,
        documentId: document._id,
        action,
        reason: 'NO_ACTIVE_SHARE',
        ip: requestContext?.ip,
        userAgent: requestContext?.userAgent,
      });
    }
    throw new ForbiddenError(
      'Access denied: you do not have an active permission for this document'
    );
  }

  // 5. Enforce permission granularity (VIEW cannot download)
  if (action === 'DOWNLOAD' && share.permission !== 'DOWNLOAD') {
    if (logDenied) {
      await logAccessDenied({
        actorId: actor._id,
        documentId: document._id,
        action,
        reason: 'VIEW_ONLY_DOWNLOAD_BLOCKED',
        ip: requestContext?.ip,
        userAgent: requestContext?.userAgent,
      });
    }
    throw new ForbiddenError(
      'Download forbidden: your share permission is restricted to VIEW only',
      'DOWNLOAD_FORBIDDEN'
    );
  }

  return {
    document,
    accessType: 'SHARE',
    effectivePermission: share.permission,
    share,
  };
}
