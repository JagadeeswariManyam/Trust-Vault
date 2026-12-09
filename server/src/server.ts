import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { loadEnv } from './config/env.js';
import { SupabaseStorageProvider } from './services/storageService.js';

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  await connectDatabase(env.MONGODB_URI);

  const storageProvider = new SupabaseStorageProvider(
    env.SUPABASE_URL,
    env.SUPABASE_SERVICE_ROLE_KEY,
    env.SUPABASE_BUCKET
  );

  const app = createApp({ env, storageProvider });

  const server = app.listen(env.PORT, () => {
    console.log(
      `[TrustVault API] Running in ${env.NODE_ENV} mode on port ${env.PORT}`
    );
  });

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`[TrustVault API] Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error('[TrustVault API] Fatal startup error:', message);
  process.exit(1);
});
