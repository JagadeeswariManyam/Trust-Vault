import mongoose, { Document as MongooseDocument, Schema } from 'mongoose';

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

export interface IAuditLog extends MongooseDocument {
  _id: mongoose.Types.ObjectId;
  eventId: string;
  sequenceNumber: number;
  actorId: mongoose.Types.ObjectId | null;
  action: AuditAction;
  documentId: mongoose.Types.ObjectId | null;
  targetUserId: mongoose.Types.ObjectId | null;
  timestamp: Date;
  timestampIso: string;
  previousHash: string;
  eventHash: string;
  metadata: Record<string, unknown>;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    eventId: {
      type: String,
      required: true,
      unique: true,
    },
    sequenceNumber: {
      type: Number,
      required: true,
      unique: true,
      min: 1,
    },
    actorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    action: {
      type: String,
      enum: [
        'REGISTER',
        'LOGIN',
        'LOGIN_FAILED',
        'LOGOUT',
        'UPLOAD',
        'SHARE',
        'PERMISSION_CHANGE',
        'REVOKE',
        'VIEW',
        'DOWNLOAD',
        'DELETE',
        'ACCESS_DENIED',
      ],
      required: true,
      index: true,
    },
    documentId: {
      type: Schema.Types.ObjectId,
      ref: 'Document',
      default: null,
      index: true,
    },
    targetUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    timestamp: {
      type: Date,
      required: true,
      index: true,
    },
    timestampIso: {
      type: String,
      required: true,
    },
    previousHash: {
      type: String,
      required: true,
      match: /^[a-f0-9]{64}$/,
    },
    eventHash: {
      type: String,
      required: true,
      unique: true,
      match: /^[a-f0-9]{64}$/,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: false,
    versionKey: false,
  }
);

auditLogSchema.index({ documentId: 1, timestamp: -1 });
auditLogSchema.index({ actorId: 1, timestamp: -1 });

// Append-only enforcement at the Mongoose ODM layer
const immutableError = (): Error =>
  new Error('AuditLog is append-only: updates and deletions are prohibited');

auditLogSchema.pre('updateOne', function (next) {
  next(immutableError());
});
auditLogSchema.pre('updateMany', function (next) {
  next(immutableError());
});
auditLogSchema.pre('findOneAndUpdate', function (next) {
  next(immutableError());
});
auditLogSchema.pre('replaceOne', function (next) {
  next(immutableError());
});
auditLogSchema.pre('deleteOne', function (next) {
  next(immutableError());
});
auditLogSchema.pre('deleteMany', function (next) {
  next(immutableError());
});
auditLogSchema.pre('findOneAndDelete', function (next) {
  next(immutableError());
});

export const AuditLog = mongoose.model<IAuditLog>('AuditLog', auditLogSchema);
