export type UserRole = 'USER' | 'ADMIN';
export type SharePermission = 'VIEW' | 'DOWNLOAD';
export type ShareStatus = 'ACTIVE' | 'REVOKED';
export type AuditAction =
  | 'REGISTER'
  | 'LOGIN'
  | 'LOGIN_FAILED'
  | 'LOGOUT'
  | 'UPLOAD'
  | 'SHARE'
  | 'PERMISSION_CHANGE'
  | 'REVOKE'
  | 'VIEW'
  | 'DOWNLOAD'
  | 'DELETE'
  | 'ACCESS_DENIED';

export interface User {
  _id?: string;
  id?: string;
  fullName: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface OwnedDocument {
  id: string;
  ownerId: string;
  originalFilename: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  checksumSha256: string;
  description: string;
  previewable: boolean;
  activeShareCount: number;
  sharingStatus: 'PRIVATE' | 'SHARED';
  createdAt: string;
  updatedAt: string;
}

export interface SharedDocument {
  shareId: string;
  documentId: string;
  originalFilename: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  checksumSha256: string;
  description: string;
  previewable: boolean;
  permission: SharePermission;
  grantedAt: string;
  createdAt: string;
  owner: {
    id: string;
    fullName: string;
    email: string;
  } | null;
}

export interface DocumentShareRecord {
  id: string;
  documentId: string;
  ownerId: string;
  recipientId: string;
  recipient: {
    id: string;
    fullName: string;
    email: string;
  } | null;
  permission: SharePermission;
  status: ShareStatus;
  grantedBy: string;
  grantedAt: string;
  revokedBy: string | null;
  revokedAt: string | null;
}

export interface RecipientCandidate {
  id: string;
  fullName: string;
  email: string;
}

export interface AuditLogEntry {
  id: string;
  eventId: string;
  sequenceNumber: number;
  action: AuditAction;
  actor: {
    id: string;
    fullName: string;
    email: string;
  } | null;
  document: {
    id: string;
    originalFilename: string;
    isDeleted: boolean;
  } | null;
  targetUser: {
    id: string;
    fullName: string;
    email: string;
  } | null;
  timestamp: string;
  timestampIso: string;
  previousHash: string;
  eventHash: string;
  metadata: Record<string, unknown>;
}

export interface AuditPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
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

export interface AdminDocumentItem {
  id: string;
  originalFilename: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  checksumSha256: string;
  isDeleted: boolean;
  deletedAt: string | null;
  activeShareCount: number;
  createdAt: string;
  owner: {
    id: string;
    fullName: string;
    email: string;
  } | null;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export interface ApiFailure {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Array<{ path?: string; message: string }>;
  };
}
