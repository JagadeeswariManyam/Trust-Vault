import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  History,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { getApiErrorMessage } from '../services/api';
import { vaultService } from '../services/vaultService';
import {
  AuditAction,
  AuditLogEntry,
  AuditPagination,
  AuditVerificationResult,
  OwnedDocument,
} from '../types/api';
import {
  formatDateTime,
  getActionBadgeClasses,
  truncateHash,
} from '../utils/formatters';

const AUDIT_ACTIONS: AuditAction[] = [
  'UPLOAD',
  'SHARE',
  'PERMISSION_CHANGE',
  'REVOKE',
  'VIEW',
  'DOWNLOAD',
  'DELETE',
  'ACCESS_DENIED',
  'LOGIN',
  'LOGOUT',
  'REGISTER',
  'LOGIN_FAILED',
];

export function AuditTrailPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const initialDocId = searchParams.get('documentId') ?? '';

  const [ownedDocs, setOwnedDocs] = useState<OwnedDocument[]>([]);
  const [selectedDocId, setSelectedDocId] = useState(initialDocId);
  const [selectedAction, setSelectedAction] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [pagination, setPagination] = useState<AuditPagination>({
    page: 1,
    limit: 15,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [verification, setVerification] = useState<AuditVerificationResult | null>(null);
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    vaultService
      .listOwnedDocuments()
      .then(setOwnedDocs)
      .catch(() => {});
  }, []);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = selectedDocId
        ? await vaultService.getDocumentAuditLogs(selectedDocId, {
            page,
            limit: 15,
            action: selectedAction || undefined,
            from: fromDate || undefined,
            to: toDate || undefined,
          })
        : await vaultService.getMyAuditLogs({
            action: selectedAction || undefined,
            from: fromDate || undefined,
            to: toDate || undefined,
            page,
            limit: 15,
          });
      setLogs(data.logs);
      setPagination(data.pagination);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load audit trail'));
    } finally {
      setLoading(false);
    }
  }, [selectedDocId, selectedAction, fromDate, toDate, page]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const handleVerifyChain = async () => {
    setVerifying(true);
    setError(null);
    try {
      const report = await vaultService.verifyAuditChain();
      setVerification(report);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to verify cryptographic audit chain'));
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    if (user?.role === 'ADMIN') {
      void handleVerifyChain();
    }
  }, [user?.role]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Tamper-Evident Audit Trail</h1>
          <p className="mt-1 text-sm text-slate-400">
            Append-only SHA-256 hash-chained ledger. Records cannot be modified or deleted
            through any application API.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300">
          <Lock className="h-3.5 w-3.5 text-emerald-400" />
          Read-Only Ledger
        </span>
      </div>

      {/* Integrity Verification Panel */}
      {user?.role === 'ADMIN' ? (
        <div
          className={`rounded-2xl border p-5 ${
            verification?.valid === false
              ? 'border-rose-500/40 bg-rose-950/30'
              : 'border-emerald-500/30 bg-emerald-950/20'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              {verification?.valid === false ? (
                <ShieldAlert className="mt-0.5 h-5 w-5 text-rose-400" />
              ) : (
                <ShieldCheck className="mt-0.5 h-5 w-5 text-emerald-400" />
              )}
              <div>
                <h2 className="text-sm font-semibold text-white">
                  {verification
                    ? verification.valid
                      ? `Cryptographic Hash Chain Verified (${verification.totalEvents} events intact)`
                      : `Integrity Tampering Detected at Sequence #${verification.failedSequenceNumber}`
                    : 'Global Audit Chain Verification'}
                </h2>
                <p className="mt-1 font-mono text-xs text-slate-300">
                  {verification
                    ? verification.valid
                      ? `Head Seq: #${verification.headSequenceNumber} · Head Hash: ${truncateHash(
                          verification.headEventHash,
                          14,
                          10
                        )}`
                      : verification.failureReason
                    : 'Click Verify Integrity to recompute every SHA-256 link from genesis.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleVerifyChain()}
              disabled={verifying}
              className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
            >
              {verifying ? 'Verifying...' : 'Re-Verify Chain Integrity'}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-3 rounded-2xl border border-cyan-500/25 bg-cyan-950/20 p-4 text-xs text-cyan-100">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
          <p>
            Showing cryptographic audit records strictly scoped to your owned documents and
            your account sessions. Each row includes its sequential number and SHA-256 chain
            hashes (<code className="text-cyan-300">previousHash &rarr; eventHash</code>).
            Full global chain verification is restricted to administrators.
          </p>
        </div>
      )}

      {/* Filters */}
      <div className="tv-glass rounded-2xl p-4">
        <div className="grid gap-3 md:grid-cols-4">
          <select
            value={selectedDocId}
            onChange={(e) => {
              setSelectedDocId(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-700/90 bg-slate-950/80 px-3 py-2.5 text-xs text-white focus:border-cyan-500 focus:outline-none"
          >
            <option value="">All My Documents &amp; Auth Events</option>
            {ownedDocs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.originalFilename}
              </option>
            ))}
          </select>

          <select
            value={selectedAction}
            onChange={(e) => {
              setSelectedAction(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-700/90 bg-slate-950/80 px-3 py-2.5 text-xs text-white focus:border-cyan-500 focus:outline-none"
          >
            <option value="">All Actions</option>
            {AUDIT_ACTIONS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-700/90 bg-slate-950/80 px-3 py-2.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
          />

          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-700/90 bg-slate-950/80 px-3 py-2.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
          />
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-950/40 p-4 text-sm text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Read-Only Audit Table */}
      <div className="tv-glass overflow-hidden rounded-2xl">
        {loading ? (
          <div className="p-12 text-center text-sm text-slate-400">
            Loading audit events...
          </div>
        ) : logs.length === 0 ? (
          <div className="p-12 text-center">
            <History className="mx-auto h-10 w-10 text-slate-600" />
            <p className="mt-3 text-sm text-slate-400">
              No audit records match your current filters.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/50 uppercase tracking-wider text-slate-400">
                  <th className="px-4 py-3 font-medium">Seq</th>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Actor</th>
                  <th className="px-4 py-3 font-medium">Document</th>
                  <th className="px-4 py-3 font-medium">Target User</th>
                  <th className="px-4 py-3 font-medium">SHA-256 Link</th>
                  <th className="px-4 py-3 font-medium">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-900/40">
                    <td className="px-4 py-3.5 font-mono text-slate-300">
                      #{log.sequenceNumber}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${getActionBadgeClasses(
                          log.action
                        )}`}
                      >
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-slate-200">
                        {log.actor?.fullName ?? 'Anonymous / System'}
                      </p>
                      {log.actor?.email && (
                        <p className="font-mono text-[11px] text-slate-500">
                          {log.actor.email}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-slate-200">
                      {log.document?.originalFilename ?? '—'}
                      {log.document?.isDeleted && (
                        <span className="ml-1.5 text-[10px] text-rose-400">(deleted)</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-slate-300">
                      {log.targetUser?.email ?? '—'}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[11px] text-slate-400">
                      <div title={`Prev: ${log.previousHash}`}>
                        prev: {truncateHash(log.previousHash, 6, 4)}
                      </div>
                      <div className="text-cyan-400" title={`Hash: ${log.eventHash}`}>
                        hash: {truncateHash(log.eventHash, 6, 4)}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-slate-400">
                      {formatDateTime(log.timestamp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-800 px-5 py-3 text-xs text-slate-400">
          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} total
            records)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-200 hover:bg-slate-800 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-200 hover:bg-slate-800 disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
