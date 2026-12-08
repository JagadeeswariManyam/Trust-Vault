import { Express } from 'express';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../app.js';
import { loadEnv } from '../config/env.js';
import { InMemoryPrivateStorageProvider } from '../services/storageService.js';

export interface TestSessionAgent {
  agent: ReturnType<typeof request.agent>;
  csrfToken: string;
  userId?: string;
}

export async function startTestMongoReplSet(): Promise<MongoMemoryReplSet> {
  const replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  const uri = replSet.getUri();
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri);
  return replSet;
}

export async function stopTestMongoReplSet(
  replSet: MongoMemoryReplSet | undefined
): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (replSet) {
    await replSet.stop();
  }
}

export function buildTestApp(options?: {
  authMax?: number;
  apiMax?: number;
  maxFileSizeMb?: string;
}): {
  app: Express;
  storage: InMemoryPrivateStorageProvider;
} {
  const env = loadEnv({
    NODE_ENV: 'test',
    PORT: '5055',
    MONGODB_URI: 'mongodb://localhost:27017/trustvault_test',
    SESSION_SECRET: 'test-session-secret-with-at-least-64-characters-for-security-checks-1234',
    FRONTEND_URL: 'http://localhost:5173',
    SUPABASE_URL: 'https://example-test.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key-at-least-twenty-chars',
    SUPABASE_BUCKET: 'trustvault-test-bucket',
    MAX_FILE_SIZE_MB: options?.maxFileSizeMb ?? '1',
    AUTH_RATE_LIMIT_MAX_REQUESTS: String(options?.authMax ?? 200),
    RATE_LIMIT_MAX_REQUESTS: String(options?.apiMax ?? 2000),
  });

  const storage = new InMemoryPrivateStorageProvider();
  const app = createApp({
    env,
    storageProvider: storage,
    rateLimitOverrides: {
      authMax: options?.authMax ?? 200,
      apiMax: options?.apiMax ?? 2000,
    },
  });

  return { app, storage };
}

export async function registerAndAuthAgent(
  app: Express,
  payload: { fullName: string; email: string; password: string }
): Promise<TestSessionAgent> {
  const agent = request.agent(app);
  const csrfRes = await agent.get('/api/auth/csrf-token').expect(200);
  const initialCsrf = csrfRes.body.data.csrfToken as string;

  const regRes = await agent
    .post('/api/auth/register')
    .set('X-CSRF-Token', initialCsrf)
    .send({
      fullName: payload.fullName,
      email: payload.email,
      password: payload.password,
      confirmPassword: payload.password,
    })
    .expect(201);

  return {
    agent,
    csrfToken: regRes.body.data.csrfToken as string,
    userId: regRes.body.data.user._id as string,
  };
}

export async function loginAgent(
  app: Express,
  email: string,
  password: string
): Promise<TestSessionAgent> {
  const agent = request.agent(app);
  const csrfRes = await agent.get('/api/auth/csrf-token').expect(200);
  const initialCsrf = csrfRes.body.data.csrfToken as string;

  const loginRes = await agent
    .post('/api/auth/login')
    .set('X-CSRF-Token', initialCsrf)
    .send({ email, password })
    .expect(200);

  return {
    agent,
    csrfToken: loginRes.body.data.csrfToken as string,
    userId: loginRes.body.data.user._id as string,
  };
}

export function createSamplePdfBuffer(label = 'Confidential Document'): Buffer {
  return Buffer.from(`%PDF-1.4\n%TrustVault Test\n(${label})\n%%EOF`, 'utf8');
}

export function createSampleDocxBuffer(): Buffer {
  // Minimal valid PKZIP header + markers validated for DOCX uploads
  return Buffer.from(
    'PK\x03\x04\x14\x00\x00\x00[Content_Types].xml word/document.xml sample docx payload',
    'latin1'
  );
}
