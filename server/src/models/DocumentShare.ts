import mongoose, { Document as MongooseDocument, Schema } from 'mongoose';

export type SharePermission = 'VIEW' | 'DOWNLOAD';
export type ShareStatus = 'ACTIVE' | 'REVOKED';

export interface IDocumentShare extends MongooseDocument {
  _id: mongoose.Types.ObjectId;
  documentId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  recipientId: mongoose.Types.ObjectId;
  permission: SharePermission;
  status: ShareStatus;
  grantedBy: mongoose.Types.ObjectId;
  grantedAt: Date;
  revokedBy: mongoose.Types.ObjectId | null;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const documentShareSchema = new Schema<IDocumentShare>(
  {
    documentId: {
      type: Schema.Types.ObjectId,
      ref: 'Document',
      required: true,
      index: true,
    },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    recipientId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    permission: {
      type: String,
      enum: ['VIEW', 'DOWNLOAD'],
      required: true,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'REVOKED'],
      default: 'ACTIVE',
      required: true,
    },
    grantedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    grantedAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
    revokedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate ACTIVE share permissions for the same (documentId, recipientId)
// while preserving historical REVOKED share records for forensic auditability.
documentShareSchema.index(
  { documentId: 1, recipientId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'ACTIVE' },
  }
);

documentShareSchema.index({ recipientId: 1, status: 1, grantedAt: -1 });
documentShareSchema.index({ ownerId: 1, status: 1, grantedAt: -1 });
documentShareSchema.index({ documentId: 1, status: 1 });

export const DocumentShare = mongoose.model<IDocumentShare>(
  'DocumentShare',
  documentShareSchema
);
