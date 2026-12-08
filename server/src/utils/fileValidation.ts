import path from 'node:path';
import { BadRequestError, UnsupportedMediaTypeError } from './errors.js';

export interface ValidatedFileInfo {
  sanitizedFilename: string;
  extension: string;
  mimeType: string;
  previewable: boolean;
}

interface AllowedFileSpec {
  extension: string;
  acceptedDeclaredMimes: string[];
  canonicalMime: string;
  previewable: boolean;
  verifyContent: (buffer: Buffer) => boolean;
}

const textDecoder = new TextDecoder('utf-8', { fatal: true });

function hasPrefix(buffer: Buffer, bytes: number[]): boolean {
  if (buffer.length < bytes.length) return false;
  for (let i = 0; i < bytes.length; i++) {
    if (buffer[i] !== bytes[i]) return false;
  }
  return true;
}

function isSafeUtf8Text(buffer: Buffer): boolean {
  if (buffer.length === 0) return false;
  // Reject NUL bytes (binary indicator)
  if (buffer.includes(0x00)) return false;
  // Reject common executable / archive / PDF magic headers disguised as text
  if (
    hasPrefix(buffer, [0x4d, 0x5a]) || // MZ (PE/EXE/DLL)
    hasPrefix(buffer, [0x7f, 0x45, 0x4c, 0x46]) || // ELF
    hasPrefix(buffer, [0x50, 0x4b, 0x03, 0x04]) || // ZIP/JAR
    hasPrefix(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d]) // %PDF-
  ) {
    return false;
  }
  try {
    textDecoder.decode(buffer);
    return true;
  } catch {
    return false;
  }
}

const ALLOWED_FILE_SPECS: AllowedFileSpec[] = [
  {
    extension: '.pdf',
    acceptedDeclaredMimes: ['application/pdf'],
    canonicalMime: 'application/pdf',
    previewable: true,
    verifyContent: (buf) => hasPrefix(buf, [0x25, 0x50, 0x44, 0x46, 0x2d]), // %PDF-
  },
  {
    extension: '.png',
    acceptedDeclaredMimes: ['image/png'],
    canonicalMime: 'image/png',
    previewable: true,
    verifyContent: (buf) => hasPrefix(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  },
  {
    extension: '.jpg',
    acceptedDeclaredMimes: ['image/jpeg', 'image/jpg'],
    canonicalMime: 'image/jpeg',
    previewable: true,
    verifyContent: (buf) => hasPrefix(buf, [0xff, 0xd8, 0xff]),
  },
  {
    extension: '.jpeg',
    acceptedDeclaredMimes: ['image/jpeg', 'image/jpg'],
    canonicalMime: 'image/jpeg',
    previewable: true,
    verifyContent: (buf) => hasPrefix(buf, [0xff, 0xd8, 0xff]),
  },
  {
    extension: '.webp',
    acceptedDeclaredMimes: ['image/webp'],
    canonicalMime: 'image/webp',
    previewable: true,
    verifyContent: (buf) =>
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP',
  },
  {
    extension: '.txt',
    acceptedDeclaredMimes: ['text/plain'],
    canonicalMime: 'text/plain',
    previewable: true,
    verifyContent: isSafeUtf8Text,
  },
  {
    extension: '.csv',
    acceptedDeclaredMimes: ['text/csv', 'application/csv', 'text/plain', 'application/vnd.ms-excel'],
    canonicalMime: 'text/csv',
    previewable: true,
    verifyContent: isSafeUtf8Text,
  },
  {
    extension: '.md',
    acceptedDeclaredMimes: ['text/markdown', 'text/x-markdown', 'text/plain'],
    canonicalMime: 'text/markdown',
    previewable: true,
    verifyContent: isSafeUtf8Text,
  },
  {
    extension: '.json',
    acceptedDeclaredMimes: ['application/json', 'text/json', 'text/plain'],
    canonicalMime: 'application/json',
    previewable: true,
    verifyContent: (buf) => {
      if (!isSafeUtf8Text(buf)) return false;
      try {
        JSON.parse(buf.toString('utf8'));
        return true;
      } catch {
        return false;
      }
    },
  },
  {
    extension: '.docx',
    acceptedDeclaredMimes: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/zip',
    ],
    canonicalMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    previewable: false,
    verifyContent: (buf) => {
      if (!hasPrefix(buf, [0x50, 0x4b, 0x03, 0x04])) return false;
      const contentSlice = buf.subarray(0, Math.min(buf.length, 65536)).toString('latin1');
      return contentSlice.includes('[Content_Types].xml') && contentSlice.includes('word/');
    },
  },
];

export const PREVIEWABLE_MIMES = new Set(
  ALLOWED_FILE_SPECS.filter((s) => s.previewable).map((s) => s.canonicalMime)
);

export function sanitizeFilename(rawName: string): string {
  const base = path.basename(rawName || 'document');
  // Remove control chars, quotes, and path characters
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\x00-\x1f\x7f"\\/<>:|?*]/g, '_').trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new BadRequestError('Invalid filename', 'INVALID_FILENAME');
  }
  const ext = path.extname(cleaned);
  const nameWithoutExt = cleaned.slice(0, cleaned.length - ext.length).slice(0, 180);
  return `${nameWithoutExt || 'document'}${ext.toLowerCase()}`;
}

export function validateUploadedFile(
  originalName: string,
  declaredMimeType: string,
  buffer: Buffer
): ValidatedFileInfo {
  if (!buffer || buffer.length === 0) {
    throw new BadRequestError('Uploaded file cannot be empty', 'EMPTY_FILE');
  }

  const sanitizedFilename = sanitizeFilename(originalName);
  const extension = path.extname(sanitizedFilename).toLowerCase();

  if (!extension) {
    throw new UnsupportedMediaTypeError('File must have a supported extension');
  }

  const spec = ALLOWED_FILE_SPECS.find((entry) => entry.extension === extension);
  if (!spec) {
    throw new UnsupportedMediaTypeError(
      `Unsupported file extension '${extension}'. Allowed: PDF, PNG, JPG, WEBP, TXT, CSV, MD, JSON, DOCX`
    );
  }

  const normalizedDeclaredMime = (declaredMimeType || '').split(';')[0].trim().toLowerCase();
  if (!spec.acceptedDeclaredMimes.includes(normalizedDeclaredMime)) {
    throw new UnsupportedMediaTypeError(
      `Declared MIME type '${normalizedDeclaredMime}' does not match extension '${extension}'`
    );
  }

  if (!spec.verifyContent(buffer)) {
    throw new UnsupportedMediaTypeError(
      `File binary signature does not match declared type '${extension}'`
    );
  }

  return {
    sanitizedFilename,
    extension,
    mimeType: spec.canonicalMime,
    previewable: spec.previewable,
  };
}

export function isPreviewableMime(mimeType: string): boolean {
  return PREVIEWABLE_MIMES.has(mimeType);
}
