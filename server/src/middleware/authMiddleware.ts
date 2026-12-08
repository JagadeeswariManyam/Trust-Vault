import { NextFunction, Request, Response } from 'express';
import { IUser, User } from '../models/User.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';

declare module 'express-session' {
  interface SessionData {
    userId?: string;
    csrfToken?: string;
  }
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      currentUser?: IUser;
    }
  }
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.session?.userId;
    if (!userId) {
      throw new UnauthorizedError('Authentication required');
    }

    const user = await User.findById(userId);
    if (!user || !user.isActive) {
      req.session.destroy(() => {});
      throw new UnauthorizedError('Session is invalid or account is inactive');
    }

    req.currentUser = user;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.currentUser) {
    next(new UnauthorizedError('Authentication required'));
    return;
  }
  if (req.currentUser.role !== 'ADMIN') {
    next(new ForbiddenError('Administrator privileges required'));
    return;
  }
  next();
}
