import argon2 from 'argon2';
import { NextFunction, Request, Response } from 'express';
import { getEnv } from '../config/env.js';
import { ensureCsrfToken, rotateCsrfToken } from '../middleware/csrfMiddleware.js';
import { User } from '../models/User.js';
import { recordAuditEvent, runAuditTransaction } from '../services/auditService.js';
import { ConflictError, UnauthorizedError } from '../utils/errors.js';

const ARGON2_OPTIONS: argon2.Options & { raw?: false } = {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
};

// Dummy pre-computed Argon2id hash to equalize timing when email does not exist
const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,t=3,p=1$c29tZXNhbHR2YWx1ZTEyMzQ$8r6a7V3qY3z2x4K9pL1mN5bV7cX0zQ2wE4rT6yU8iO0';

function getRequestMetadata(req: Request): { ip: string | null; userAgent: string | null } {
  return {
    ip: req.ip ?? null,
    userAgent: req.get('user-agent') ?? null,
  };
}

function regenerateSessionAsync(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

function saveSessionAsync(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.save((err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

function destroySessionAsync(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.destroy((err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

export async function getCsrfToken(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const env = getEnv();
    const csrfToken = ensureCsrfToken(req, env.CSRF_TOKEN_BYTES);
    await saveSessionAsync(req);
    res.status(200).json({
      success: true,
      data: { csrfToken },
    });
  } catch (err) {
    next(err);
  }
}

export async function register(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const env = getEnv();
    const { fullName, email, password } = req.body as {
      fullName: string;
      email: string;
      password: string;
    };

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      throw new ConflictError('An account with this email already exists', 'EMAIL_EXISTS');
    }

    const passwordHash = await argon2.hash(password, ARGON2_OPTIONS);
    const reqMeta = getRequestMetadata(req);

    const { result: createdUser } = await runAuditTransaction(async (session) => {
      const [userDoc] = await User.create(
        [
          {
            fullName,
            email,
            passwordHash,
            role: 'USER', // Always enforce ordinary USER role on public registration
            isActive: true,
          },
        ],
        { session }
      );

      return {
        result: userDoc,
        audit: {
          actorId: userDoc._id,
          action: 'REGISTER' as const,
          metadata: {
            email: userDoc.email,
            ...reqMeta,
          },
        },
      };
    });

    await regenerateSessionAsync(req);
    req.session.userId = createdUser._id.toString();
    const csrfToken = rotateCsrfToken(req, env.CSRF_TOKEN_BYTES);
    await saveSessionAsync(req);

    res.status(201).json({
      success: true,
      data: {
        user: createdUser.toJSON(),
        csrfToken,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function login(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const env = getEnv();
    const { email, password } = req.body as { email: string; password: string };
    const reqMeta = getRequestMetadata(req);

    const user = await User.findOne({ email }).select('+passwordHash');

    let passwordMatches = false;
    if (user && user.passwordHash) {
      passwordMatches = await argon2.verify(user.passwordHash, password);
    } else {
      // Constant-time mitigation against account enumeration
      await argon2.verify(DUMMY_PASSWORD_HASH, password).catch(() => false);
    }

    if (!user || !user.isActive || !passwordMatches) {
      await recordAuditEvent({
        actorId: user?._id ?? null,
        action: 'LOGIN_FAILED',
        metadata: {
          attemptedEmail: email,
          reason: !user ? 'UNKNOWN_EMAIL' : !user.isActive ? 'INACTIVE_ACCOUNT' : 'BAD_PASSWORD',
          ...reqMeta,
        },
      }).catch(() => {});

      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    // Regenerate session ID BEFORE binding user identity to prevent session fixation
    await regenerateSessionAsync(req);
    req.session.userId = user._id.toString();
    const csrfToken = rotateCsrfToken(req, env.CSRF_TOKEN_BYTES);

    // Record LOGIN audit event; if audit logging fails, destroy session and abort login
    try {
      await recordAuditEvent({
        actorId: user._id,
        action: 'LOGIN',
        metadata: {
          email: user.email,
          ...reqMeta,
        },
      });
    } catch (auditErr) {
      await destroySessionAsync(req).catch(() => {});
      throw auditErr;
    }

    await saveSessionAsync(req);

    res.status(200).json({
      success: true,
      data: {
        user: user.toJSON(),
        csrfToken,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function logout(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const env = getEnv();
    const user = req.currentUser!;
    const reqMeta = getRequestMetadata(req);

    await recordAuditEvent({
      actorId: user._id,
      action: 'LOGOUT',
      metadata: {
        email: user.email,
        ...reqMeta,
      },
    });

    await destroySessionAsync(req);

    res.clearCookie('tv.sid', {
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: env.resolvedSameSite,
      path: '/',
    });

    res.status(200).json({
      success: true,
      data: { message: 'Logged out successfully' },
    });
  } catch (err) {
    next(err);
  }
}

export async function me(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const env = getEnv();
    const csrfToken = ensureCsrfToken(req, env.CSRF_TOKEN_BYTES);
    await saveSessionAsync(req);

    res.status(200).json({
      success: true,
      data: {
        user: req.currentUser!.toJSON(),
        csrfToken,
      },
    });
  } catch (err) {
    next(err);
  }
}
