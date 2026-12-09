import mongoose from 'mongoose';

let listenersRegistered = false;

export async function connectDatabase(mongoUri: string): Promise<typeof mongoose> {
  mongoose.set('strictQuery', true);

  if (!listenersRegistered) {
    listenersRegistered = true;
    mongoose.connection.on('error', (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[TrustVault DB] MongoDB connection error:', msg);
    });
    mongoose.connection.on('disconnected', () => {
      if (process.env.NODE_ENV !== 'test') {
        console.warn('[TrustVault DB] MongoDB disconnected');
      }
    });
  }

  return mongoose.connect(mongoUri, {
    autoIndex: true,
    serverSelectionTimeoutMS: 10000,
  });
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
