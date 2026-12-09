import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FileText,
  History,
  Lock,
  Share2,
  ShieldCheck,
  UploadCloud,
  Users,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { getApiErrorMessage } from '../services/api';
import { vaultService } from '../services/vaultService';
import { AuditLogEntry, OwnedDocument, SharedDocument } from '../types/api';
import {
  formatDateTime,
  getActionBadgeClasses,
  truncateHash,
} from '../utils/formatters';

export function OverviewPage() {
  const { user } = useAuth();
  const [ownedDocs, setOwnedDocs] = useState<OwnedDocument[]>([]);
  const [sharedDocs, setSharedDocs] = useState<SharedDocument[]>([]);
  const [recentLogs, setRecentLogs] = useState<AuditLogEntry[]>([]);
  const [totalAuditEvents, setTotalAuditEvents] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      vaultService.listOwnedDocuments(),
      vaultService.listSharedWithMe(),
      vaultService.getMyAuditLogs({ page: 1, limit: 8 }),
    ])
      .then(([owned, shared, auditData]) => {
        if (!active) return;
        setOwnedDocs(owned);
        setSharedDocs(shared);
        setRecentLogs(auditData.logs);
        setTotalAuditEvents(auditData.pagination.total);
      })
      .catch((err) => {
        if (active) setError(getApiErrorMessage(err, 'Failed to load vault overview'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const totalActiveShares = ownedDocs.reduce((sum, d) => sum + d.activeShareCount, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">
            Security Overview, {user?.fullName}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Live metrics fetched directly from your encrypted vault and append-only audit log.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            to="/dashboard/upload"
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition hover:brightness-110"
          >
            <UploadCloud className="h-4 w-4" />
            Upload Document
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/40 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Real Metric Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: 'Owned Documents',
            value: loading ? '...' : ownedDocs.length,
            sub: 'Private by default until shared',
            icon: FileText,
            tone: 'text-blue-400 bg-blue-500/15 ring-blue-500/30',
          },
          {
            label: 'Active Recipient Grants',
            value: loading ? '...' : totalActiveShares,
            sub: 'Server-enforced permissions',
            icon: Share2,
            tone: 'text-cyan-400 bg-cyan-500/15 ring-cyan-500/30',
          },
          {
            label: 'Shared With Me',
            value: loading ? '...' : sharedDocs.length,
            sub: 'Active VIEW / DOWNLOAD access',
            icon: Users,
            tone: 'text-emerald-400 bg-emerald-500/15 ring-emerald-500/30',
          },
          {
            label: 'Scoped Audit Events',
            value: loading ? '...' : totalAuditEvents,
            sub: 'SHA-256 hash-chained records',
            icon: History,
            tone: 'text-indigo-400 bg-indigo-500/15 ring-indigo-500/30',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="tv-glass tv-glass-hover rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
                  {card.label}
                </span>
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-xl ring-1 ${card.tone}`}
                >
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 font-mono text-3xl font-bold text-white">{card.value}</p>
              <p className="mt-1 text-xs text-slate-400">{card.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Security Guarantee Banner + Quick Navigation */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="tv-glass rounded-2xl p-6 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">Recent Audit Activity</h2>
            <Link
              to="/dashboard/audit"
              className="text-xs font-semibold text-cyan-400 hover:text-cyan-300"
            >
              View Full Audit Trail &rarr;
            </Link>
          </div>

          {loading ? (
            <div className="py-10 text-center text-sm text-slate-400">
              Loading recent audit events...
            </div>
          ) : recentLogs.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              No audit events recorded yet. Upload a document to generate your first chained
              event.
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="pb-2.5 font-medium">Seq</th>
                    <th className="pb-2.5 font-medium">Action</th>
                    <th className="pb-2.5 font-medium">Document</th>
                    <th className="pb-2.5 font-medium">Event Hash</th>
                    <th className="pb-2.5 font-medium">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {recentLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-900/40">
                      <td className="py-3 font-mono text-slate-300">
                        #{log.sequenceNumber}
                      </td>
                      <td className="py-3">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${getActionBadgeClasses(
                            log.action
                          )}`}
                        >
                          {log.action}
                        </span>
                      </td>
                      <td className="py-3 text-slate-200">
                        {log.document?.originalFilename ?? 'Account Session'}
                      </td>
                      <td className="py-3 font-mono text-slate-400">
                        {truncateHash(log.eventHash, 8, 6)}
                      </td>
                      <td className="py-3 text-slate-400">
                        {formatDateTime(log.timestamp)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="tv-glass flex flex-col justify-between rounded-2xl p-6">
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-white">
              Active Security Posture
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Your documents reside in a private Supabase bucket with unpredictable object
              keys. Files never use public or reusable signed URLs.
            </p>
            <div className="mt-5 space-y-2.5 text-xs text-slate-300">
              <div className="flex items-center gap-2">
                <Lock className="h-3.5 w-3.5 text-cyan-400" />
                <span>Zero-cache authorization checks per request</span>
              </div>
              <div className="flex items-center gap-2">
                <History className="h-3.5 w-3.5 text-cyan-400" />
                <span>Append-only SHA-256 chained audit records</span>
              </div>
            </div>
          </div>

          <div className="mt-6 space-y-2">
            <Link
              to="/dashboard/shared-access"
              className="block w-full rounded-xl border border-slate-700 bg-slate-900/70 px-4 py-2.5 text-center text-xs font-semibold text-slate-200 transition hover:border-cyan-500/40 hover:bg-slate-800"
            >
              Manage Document Permissions
            </Link>
            <Link
              to="/dashboard/shared-with-me"
              className="block w-full rounded-xl border border-slate-700 bg-slate-900/70 px-4 py-2.5 text-center text-xs font-semibold text-slate-200 transition hover:border-cyan-500/40 hover:bg-slate-800"
            >
              Browse Shared With Me
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
