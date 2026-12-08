import { Router } from 'express';
import multer from 'multer';
import { createDocumentController } from '../controllers/documentController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { csrfProtection } from '../middleware/csrfMiddleware.js';
import { StorageProvider } from '../services/storageService.js';

export function createDocumentRouter(
  storageProvider: StorageProvider,
  maxFileSizeBytes: number
): Router {
  const router = Router();
  const controller = createDocumentController(storageProvider);

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxFileSizeBytes,
      files: 1,
    },
  });

  router.post(
    '/upload',
    requireAuth,
    csrfProtection,
    upload.single('file'),
    controller.uploadDocument
  );
  router.get('/owned', requireAuth, controller.listOwnedDocuments);
  router.get('/shared', requireAuth, controller.listSharedWithMe);
  router.get('/:id', requireAuth, controller.getDocumentMetadata);
  router.get('/:id/view', requireAuth, controller.viewDocument);
  router.get('/:id/download', requireAuth, controller.downloadDocument);
  router.delete('/:id', requireAuth, csrfProtection, controller.deleteDocument);

  return router;
}
