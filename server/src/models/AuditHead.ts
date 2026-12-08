import mongoose, { Schema } from 'mongoose';

export interface IAuditHead {
  _id: string;
  lastSequenceNumber: number;
  lastEventHash: string;
  updatedAt: Date;
}

export const AUDIT_HEAD_ID = 'GLOBAL_AUDIT_HEAD';
export const GENESIS_PREVIOUS_HASH = '0'.repeat(64);

const auditHeadSchema = new Schema<IAuditHead>(
  {
    _id: {
      type: String,
      required: true,
      default: AUDIT_HEAD_ID,
    },
    lastSequenceNumber: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    lastEventHash: {
      type: String,
      required: true,
      default: GENESIS_PREVIOUS_HASH,
      match: /^[a-f0-9]{64}$/,
    },
    updatedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: false,
    versionKey: false,
  }
);

export const AuditHead = mongoose.model<IAuditHead>('AuditHead', auditHeadSchema);
