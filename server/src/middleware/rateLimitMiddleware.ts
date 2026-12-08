import rateLimit from 'express-rate-limit';
import { RequestHandler } from 'express';

export interface RateLimitConfig {
  windowMs: number;
  apiMax: number;
  authMax: number;
}

export function createRateLimiters(config: RateLimitConfig): {
  apiLimiter: RequestHandler;
  authLimiter: RequestHandler;
} {
  const apiLimiter = rateLimit({
    windowMs: config.windowMs,
    max: config.apiMax,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests from this client, please try again later.',
      },
    },
  });

  const authLimiter = rateLimit({
    windowMs: config.windowMs,
    max: config.authMax,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: false,
    message: {
      success: false,
      error: {
        code: 'AUTH_RATE_LIMITED',
        message: 'Too many authentication attempts, please try again later.',
      },
    },
  });

  return { apiLimiter, authLimiter };
}
