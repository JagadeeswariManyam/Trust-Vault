import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { ForbiddenError } from '../utils/errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function generateCsrfToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString('hex');
}

export function ensureCsrfToken(req: Request, byteLength = 32): string {
  if (!req.session.csrfToken) {
    req.session.csrfToken = generateCsrfToken(byteLength);
  }
  return req.session.csrfToken;
}

export function rotateCsrfToken(req: Request, byteLength = 32): string {
  const token = generateCsrfToken(byteLength);
  req.session.csrfToken = token;
  return token;
}

export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const headerToken = req.get('x-csrf-token');
  const sessionToken = req.session?.csrfToken;

  if (!headerToken || !sessionToken) {
    next(new ForbiddenError('Missing CSRF token', 'CSRF_TOKEN_INVALID'));
    return;
  }

  const headerBuf = Buffer.from(headerToken, 'utf8');
  const sessionBuf = Buffer.from(sessionToken, 'utf8');

  if (
    headerBuf.length !== sessionBuf.length ||
    !crypto.timingSafeEqual(headerBuf, sessionBuf)
  ) {
    next(new ForbiddenError('Invalid CSRF token', 'CSRF_TOKEN_INVALID'));
    return;
  }

  next();
}
