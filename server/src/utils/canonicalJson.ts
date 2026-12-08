import crypto from 'node:crypto';

function normalizeValue(value: unknown): unknown {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeValue(item));
  }
  if (typeof value === 'object') {
    // Handle Mongoose ObjectId or custom toJSON objects safely
    const asObj = value as Record<string, unknown>;
    if (typeof (asObj as { toHexString?: () => string }).toHexString === 'function') {
      return (asObj as { toHexString: () => string }).toHexString();
    }
    const sorted: Record<string, unknown> = {};
    const keys = Object.keys(asObj).sort();
    for (const key of keys) {
      const val = asObj[key];
      if (val !== undefined) {
        sorted[key] = normalizeValue(val);
      }
    }
    return sorted;
  }
  return value;
}

export function canonicalize(value: unknown): string {
  return JSON.stringify(normalizeValue(value));
}

export function sha256Hex(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}
