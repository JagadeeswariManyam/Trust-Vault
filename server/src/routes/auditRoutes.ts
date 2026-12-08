import { Router } from 'express';
import {
  getDocumentAuditLogs,
  getMyAuditLogs,
  verifyIntegrity,
} from '../controllers/auditController.js';
import { requireAdmin, requireAuth } from '../middleware/authMiddleware.js';
import { validateQuery } from '../middleware/validateMiddleware.js';
import { auditQuerySchema } from '../validators/documentValidators.js';

export function createAuditRouter(): Router {
  const router = Router();

  router.get(
    '/my-documents',
    requireAuth,
    validateQuery(auditQuerySchema),
    getMyAuditLogs
  );
  router.get(
    '/document/:documentId',
    requireAuth,
    validateQuery(auditQuerySchema),
    getDocumentAuditLogs
  );
  router.get('/verify', requireAuth, requireAdmin, verifyIntegrity);

  return router;
}
