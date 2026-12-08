import { Router } from 'express';
import { searchUsersByEmail } from '../controllers/userController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

export function createUserRouter(): Router {
  const router = Router();

  router.get('/search', requireAuth, searchUsersByEmail);

  return router;
}
