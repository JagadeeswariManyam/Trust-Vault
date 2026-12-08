import crypto from 'node:crypto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../utils/errors.js';

export interface StorageProvider {
  uploadObject(key: string, buffer: Buffer, contentType: string): Promise<void>;
  downloadObject(key: string): Promise<Buffer>;
  deleteObject(key: string): Promise<void>;
}

export function generateStorageKey(extension: string): string {
  const cleanExt = extension.startsWith('.') ? extension.toLowerCase() : `.${extension.toLowerCase()}`;
  const randomUuid = crypto.randomUUID();
  const entropy = crypto.randomBytes(16).toString('hex');
  return `vault/${randomUuid}-${entropy}${cleanExt}`;
}

export class SupabaseStorageProvider implements StorageProvider {
  private readonly client: SupabaseClient;
  private readonly bucket: string;

  constructor(supabaseUrl: string, serviceRoleKey: string, bucket: string) {
    this.client = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    this.bucket = bucket;
  }

  async uploadObject(key: string, buffer: Buffer, contentType: string): Promise<void> {
    const { error } = await this.client.storage.from(this.bucket).upload(key, buffer, {
      contentType,
      upsert: false,
    });

    if (error) {
      throw new AppError(
        502,
        'STORAGE_UPLOAD_FAILED',
        `Failed to store file in private storage: ${error.message}`
      );
    }
  }

  async downloadObject(key: string): Promise<Buffer> {
    const { data, error } = await this.client.storage.from(this.bucket).download(key);

    if (error || !data) {
      throw new AppError(
        502,
        'STORAGE_DOWNLOAD_FAILED',
        `Failed to retrieve file from private storage: ${error?.message ?? 'Empty response'}`
      );
    }

    const arrayBuffer = await data.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  async deleteObject(key: string): Promise<void> {
    const { error } = await this.client.storage.from(this.bucket).remove([key]);
    if (error) {
      throw new AppError(
        502,
        'STORAGE_DELETE_FAILED',
        `Failed to remove file from private storage: ${error.message}`
      );
    }
  }
}

export class InMemoryPrivateStorageProvider implements StorageProvider {
  private readonly objects = new Map<string, { buffer: Buffer; contentType: string }>();

  async uploadObject(key: string, buffer: Buffer, contentType: string): Promise<void> {
    this.objects.set(key, {
      buffer: Buffer.from(buffer),
      contentType,
    });
  }

  async downloadObject(key: string): Promise<Buffer> {
    const item = this.objects.get(key);
    if (!item) {
      throw new AppError(404, 'STORAGE_NOT_FOUND', 'Object not found in private storage');
    }
    return Buffer.from(item.buffer);
  }

  async deleteObject(key: string): Promise<void> {
    this.objects.delete(key);
  }

  // Test helper inspection
  hasObject(key: string): boolean {
    return this.objects.has(key);
  }

  objectCount(): number {
    return this.objects.size;
  }

  clear(): void {
    this.objects.clear();
  }
}
