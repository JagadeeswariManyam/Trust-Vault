import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  SESSION_SECRET: z
    .string()
    .min(32, 'SESSION_SECRET must be at least 32 characters for cryptographic security'),
  SESSION_MAX_AGE_MS: z.coerce.number().int().min(60000).default(86400000),
  COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).optional(),
  FRONTEND_URL: z
    .string()
    .url('FRONTEND_URL must be a valid URL')
    .refine((val) => !val.endsWith('/'), 'FRONTEND_URL must not have a trailing slash'),
  CORS_ORIGINS: z.string().optional(),
  CSRF_TOKEN_BYTES: z.coerce.number().int().min(16).max(64).default(32),
  SUPABASE_URL: z.string().url('SUPABASE_URL must be a valid URL'),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20, 'SUPABASE_SERVICE_ROLE_KEY is required'),
  SUPABASE_BUCKET: z.string().min(1, 'SUPABASE_BUCKET is required'),
  MAX_FILE_SIZE_MB: z.coerce.number().min(1).max(100).default(10),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(900000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).default(300),
  AUTH_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).default(15),
});

export type AppEnv = z.infer<typeof envSchema> & {
  resolvedSameSite: 'lax' | 'strict' | 'none';
  cookieSecure: boolean;
  isProductionLike: boolean;
  allowedOrigins: string[];
  maxFileSizeBytes: number;
};

let cachedEnv: AppEnv | null = null;

export function loadEnv(overrides?: Partial<Record<string, string>>): AppEnv {
  const raw = { ...process.env, ...overrides };
  const parsed = envSchema.safeParse(raw);

  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${formatted}`);
  }

  const data = parsed.data;
  const isHostedProduction =
    data.NODE_ENV !== 'test' &&
    (data.NODE_ENV === 'production' ||
      raw.RENDER === 'true' ||
      Boolean(raw.RENDER_EXTERNAL_URL));

  const isCrossSiteHttps = isHostedProduction && data.FRONTEND_URL.startsWith('https://');

  let resolvedSameSite: 'lax' | 'strict' | 'none' =
    data.COOKIE_SAME_SITE ?? (isHostedProduction ? 'none' : 'lax');

  // Cross-origin HTTPS deployments (e.g. Vercel -> Render) require SameSite=None; Secure
  if (isCrossSiteHttps && resolvedSameSite === 'lax') {
    resolvedSameSite = 'none';
  }

  if (!isHostedProduction && resolvedSameSite === 'none') {
    throw new Error('COOKIE_SAME_SITE=none requires HTTPS in production');
  }

  const extraOrigins = (data.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  const localDevOrigins =
    data.NODE_ENV === 'development'
      ? ['http://localhost:5173', 'http://127.0.0.1:5173']
      : [];

  const allowedOrigins = Array.from(
    new Set([data.FRONTEND_URL, ...extraOrigins, ...localDevOrigins])
  );

  const env: AppEnv = {
    ...data,
    resolvedSameSite,
    cookieSecure: isHostedProduction,
    isProductionLike: isHostedProduction,
    allowedOrigins,
    maxFileSizeBytes: Math.floor(data.MAX_FILE_SIZE_MB * 1024 * 1024),
  };

  cachedEnv = env;
  return env;
}

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    return loadEnv();
  }
  return cachedEnv;
}
