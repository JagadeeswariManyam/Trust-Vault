import cors from 'cors';
import express, { Express } from 'express';
import session from 'express-session';
import helmet from 'helmet';
import MongoStore from 'connect-mongo';
import mongoose from 'mongoose';
import { AppEnv } from './config/env.js';
import { errorMiddleware, notFoundMiddleware } from './middleware/errorMiddleware.js';
import { createRateLimiters, RateLimitConfig } from './middleware/rateLimitMiddleware.js';
import { createAdminRouter } from './routes/adminRoutes.js';
import { createAuditRouter } from './routes/auditRoutes.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createDocumentRouter } from './routes/documentRoutes.js';
import { createShareRouter } from './routes/shareRoutes.js';
import { createUserRouter } from './routes/userRoutes.js';
import { StorageProvider } from './services/storageService.js';
import { ForbiddenError } from './utils/errors.js';

export interface CreateAppOptions {
  env: AppEnv;
  storageProvider: StorageProvider;
  sessionStore?: session.Store;
  rateLimitOverrides?: Partial<RateLimitConfig>;
}

export function createApp(options: CreateAppOptions): Express {
  const { env, storageProvider, sessionStore, rateLimitOverrides } = options;
  const app = express();

  if (env.isProductionLike) {
    app.set('trust proxy', 1);
  }

  app.disable('x-powered-by');
  app.set('etag', false);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'self'"],
        },
      },
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        const normalizedOrigin = origin.replace(/\/+$/, '');
        if (env.allowedOrigins.includes(normalizedOrigin)) {
          callback(null, true);
          return;
        }
        callback(new ForbiddenError('Origin not allowed by CORS policy', 'CORS_FORBIDDEN'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Cache-Control', 'Pragma'],
      exposedHeaders: ['Content-Disposition', 'Content-Type'],
    })
  );

  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));

  const resolvedSessionStore =
    sessionStore ??
    MongoStore.create({
      client: mongoose.connection.getClient() as never,
      collectionName: 'sessions',
      ttl: Math.floor(env.SESSION_MAX_AGE_MS / 1000),
      autoRemove: 'native',
      stringify: false,
    });

  app.use(
    session({
      name: 'tv.sid',
      secret: env.SESSION_SECRET,
      store: resolvedSessionStore,
      resave: false,
      saveUninitialized: false,
      rolling: false,
      cookie: {
        httpOnly: true,
        secure: env.cookieSecure,
        sameSite: env.resolvedSameSite,
        maxAge: env.SESSION_MAX_AGE_MS,
        path: '/',
      },
    })
  );

  const { apiLimiter, authLimiter } = createRateLimiters({
    windowMs: rateLimitOverrides?.windowMs ?? env.RATE_LIMIT_WINDOW_MS,
    apiMax: rateLimitOverrides?.apiMax ?? env.RATE_LIMIT_MAX_REQUESTS,
    authMax: rateLimitOverrides?.authMax ?? env.AUTH_RATE_LIMIT_MAX_REQUESTS,
  });

  app.use('/api', apiLimiter);

  app.get('/api/health', (_req, res) => {
    const isConnected = mongoose.connection.readyState === 1;
    res.status(isConnected ? 200 : 503).json({
      success: isConnected,
      data: {
        status: isConnected ? 'ok' : 'degraded',
        service: 'TrustVault API',
        database: isConnected ? 'connected' : 'disconnected',
        timestamp: new Date().toISOString(),
      },
    });
  });

  app.use('/api/auth', createAuthRouter(authLimiter));
  app.use('/api/users', createUserRouter());
  app.use(
    '/api/documents',
    createDocumentRouter(storageProvider, env.maxFileSizeBytes)
  );
  app.use('/api/shares', createShareRouter());
  app.use('/api/audit', createAuditRouter());
  app.use('/api/admin', createAdminRouter());

  app.use(notFoundMiddleware);
  app.use(errorMiddleware);

  return app;
}
