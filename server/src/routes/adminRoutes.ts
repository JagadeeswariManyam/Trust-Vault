import { Router } from 'express';
import {
  listAllDocuments,
  listAllUsers,
  listGlobalAuditLogs,
} from '../controllers/adminController.js';
import { requireAdmin, requireAuth } from '../middleware/authMiddleware.js';
import { validateQuery } from '../middleware/validateMiddleware.js';
import { auditQuerySchema } from '../validators/documentValidators.js';

export function createAdminRouter(): Router {
  const router = Router();

  router.use(requireAuth, requireAdmin);

  router.get('/users', listAllUsers);
  router.get('/documents', listAllDocuments);
  router.get('/audit', validateQuery(auditQuerySchema), listGlobalAuditLogs);

  return router;
}
