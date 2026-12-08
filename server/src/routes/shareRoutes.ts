import { Router } from 'express';
import {
  grantShare,
  listDocumentShares,
  revokeShare,
  updateSharePermission,
} from '../controllers/shareController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { csrfProtection } from '../middleware/csrfMiddleware.js';
import { validateBody } from '../middleware/validateMiddleware.js';
import { createShareSchema, updateShareSchema } from '../validators/documentValidators.js';

export function createShareRouter(): Router {
  const router = Router();

  router.post(
    '/',
    requireAuth,
    csrfProtection,
    validateBody(createShareSchema),
    grantShare
  );
  router.get('/document/:documentId', requireAuth, listDocumentShares);
  router.patch(
    '/:shareId',
    requireAuth,
    csrfProtection,
    validateBody(updateShareSchema),
    updateSharePermission
  );
  router.delete('/:shareId', requireAuth, csrfProtection, revokeShare);

  return router;
}
