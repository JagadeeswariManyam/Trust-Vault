import mongoose from 'mongoose';
import { z } from 'zod';

export const objectIdSchema = z
  .string()
  .refine((val) => mongoose.isValidObjectId(val), 'Invalid identifier format');

export const uploadMetadataSchema = z.object({
  description: z
    .string()
    .trim()
    .max(500, 'Description must not exceed 500 characters')
    .optional()
    .default(''),
});

export const createShareSchema = z.object({
  documentId: objectIdSchema,
  recipientEmail: z
    .string()
    .trim()
    .email('Valid recipient email is required')
    .max(254)
    .toLowerCase(),
  permission: z.enum(['VIEW', 'DOWNLOAD'], {
    errorMap: () => ({ message: 'Permission must be VIEW or DOWNLOAD' }),
  }),
});

export const updateShareSchema = z.object({
  permission: z.enum(['VIEW', 'DOWNLOAD'], {
    errorMap: () => ({ message: 'Permission must be VIEW or DOWNLOAD' }),
  }),
});

export const auditQuerySchema = z.object({
  documentId: objectIdSchema.optional(),
  action: z
    .enum([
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
    ])
    .optional(),
  from: z.string().datetime({ offset: true }).optional().or(z.string().date().optional()),
  to: z.string().datetime({ offset: true }).optional().or(z.string().date().optional()),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
