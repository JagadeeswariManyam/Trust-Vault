import { AuditAction } from '../types/api';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(d);
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  }).format(d);
}

export function truncateHash(hash: string, prefix = 10, suffix = 8): string {
  if (!hash || hash.length <= prefix + suffix + 3) return hash;
  return `${hash.slice(0, prefix)}...${hash.slice(-suffix)}`;
}

export function getActionBadgeClasses(action: AuditAction): string {
  switch (action) {
    case 'UPLOAD':
    case 'REGISTER':
      return 'bg-blue-500/15 text-blue-300 border-blue-500/30';
    case 'SHARE':
      return 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30';
    case 'PERMISSION_CHANGE':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    case 'REVOKE':
    case 'DELETE':
    case 'ACCESS_DENIED':
    case 'LOGIN_FAILED':
      return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
    case 'VIEW':
      return 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30';
    case 'DOWNLOAD':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    case 'LOGIN':
    case 'LOGOUT':
    default:
      return 'bg-slate-500/15 text-slate-300 border-slate-500/30';
  }
}
