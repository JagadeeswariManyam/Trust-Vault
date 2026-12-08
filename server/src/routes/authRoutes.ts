import { Router, RequestHandler } from 'express';
import {
  getCsrfToken,
  login,
  logout,
  me,
  register,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { csrfProtection } from '../middleware/csrfMiddleware.js';
import { validateBody } from '../middleware/validateMiddleware.js';
import { loginSchema, registerSchema } from '../validators/authValidators.js';

export function createAuthRouter(authLimiter: RequestHandler): Router {
  const router = Router();

  router.get('/csrf-token', getCsrfToken);
  router.post(
    '/register',
    authLimiter,
    csrfProtection,
    validateBody(registerSchema),
    register
  );
  router.post('/login', authLimiter, csrfProtection, validateBody(loginSchema), login);
  router.post('/logout', requireAuth, csrfProtection, logout);
  router.get('/me', requireAuth, me);

  return router;
}
