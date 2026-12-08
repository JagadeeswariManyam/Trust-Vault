import { useEffect, useState } from 'react';
import { ShieldAlert, ShieldCheck, Users, FileText, History } from 'lucide-react';
import { getApiErrorMessage } from '../services/api';
import { vaultService } from '../services/vaultService';
import {
  AdminDocumentItem,
  AuditLogEntry,
  AuditVerificationResult,
  User,
} from '../types/api';
import {
  formatBytes,
  formatDateTime,
  getActionBadgeClasses,
  truncateHash,
} from '../utils/formatters';

export function AdminGovernancePage() {
  const [tab, setTab] = useState<'users' | 'documents' | 'audit'>('users');
  const [users, setUsers] = useState<User[]>([]);
  const [docs, setDocs] = useState<AdminDocumentItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [verification, setVerification] = useState<AuditVerificationResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      vaultService.adminListUsers(),
      vaultService.adminListDocuments(),
      vaultService.adminListAuditLogs({ page: 1, limit: 30 }),
      vaultService.verifyAuditChain(),
    ])
      .then(([userList, docList, auditData, verifyReport]) => {
        setUsers(userList);
        setDocs(docList);
        setAuditLogs(auditData.logs);
        setVerification(verifyReport);
      })
      .catch((err) => setError(getApiErrorMessage(err, 'Failed to load admin governance data')))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Admin Governance Console</h1>
        <p className="mt-1 text-sm text-slate-400">
          Server-restricted oversight for registered users, vault inventory, global audit
          logs, and hash-chain verification.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-950/40 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {verification && (
        <div
          className={`flex items-center justify-between rounded-2xl border p-4 ${
            verification.valid
              ? 'border-emerald-500/30 bg-emerald-950/20 text-emerald-200'
              : 'border-rose-500/40 bg-rose-950/30 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-3 text-sm">
            {verification.valid ? (
              <ShieldCheck className="h-5 w-5 text-emerald-400" />
            ) : (
              <ShieldAlert className="h-5 w-5 text-rose-400" />
            )}
            <span>
              {verification.valid
                ? `Audit Chain Intact (${verification.totalEvents} sequential events verified)`
                : `Tampering Detected: ${verification.failureReason}`}
            </span>
          </div>
          <span className="font-mono text-xs">
            Head #{verification.headSequenceNumber}
          </span>
        </div>
      )}

      <div className="flex gap-2">
        {[
          { key: 'users' as const, label: `Users (${users.length})`, icon: Users },
          { key: 'documents' as const, label: `Documents (${docs.length})`, icon: FileText },
          { key: 'audit' as const, label: 'Global Audit Log', icon: History },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                tab === item.key
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="tv-glass overflow-hidden rounded-2xl">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-400">Loading admin view...</div>
        ) : tab === 'users' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/50 uppercase text-slate-400">
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {users.map((u) => (
                  <tr key={u.id ?? u.email}>
                    <td className="px-4 py-3 font-medium text-white">{u.fullName}</td>
                    <td className="px-4 py-3 font-mono text-slate-300">{u.email}</td>
                    <td className="px-4 py-3 font-mono text-cyan-300">{u.role}</td>
                    <td className="px-4 py-3 text-emerald-400">
                      {u.isActive ? 'ACTIVE' : 'DISABLED'}
                    </td>
                    <td className="px-4 py-3 text-slate-400">{formatDateTime(u.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : tab === 'documents' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/50 uppercase text-slate-400">
                  <th className="px-4 py-3">Filename</th>
                  <th className="px-4 py-3">Owner</th>
                  <th className="px-4 py-3">Size</th>
                  <th className="px-4 py-3">Active Shares</th>
                  <th className="px-4 py-3">State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {docs.map((d) => (
                  <tr key={d.id}>
                    <td className="px-4 py-3 font-medium text-white">{d.originalFilename}</td>
                    <td className="px-4 py-3 font-mono text-slate-300">
                      {d.owner?.email ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-400">{formatBytes(d.sizeBytes)}</td>
                    <td className="px-4 py-3 font-mono text-cyan-300">{d.activeShareCount}</td>
                    <td className="px-4 py-3">
                      {d.isDeleted ? (
                        <span className="text-rose-400">DELETED</span>
                      ) : (
                        <span className="text-emerald-400">ACTIVE</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/50 uppercase text-slate-400">
                  <th className="px-4 py-3">Seq</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Document</th>
                  <th className="px-4 py-3">Event Hash</th>
                  <th className="px-4 py-3">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-3 font-mono">#{l.sequenceNumber}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded border px-2 py-0.5 font-mono text-[11px] ${getActionBadgeClasses(
                          l.action
                        )}`}
                      >
                        {l.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-300">
                      {l.actor?.email ?? 'System'}
                    </td>
                    <td className="px-4 py-3 text-slate-200">
                      {l.document?.originalFilename ?? '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-cyan-300">
                      {truncateHash(l.eventHash, 8, 6)}
                    </td>
                    <td className="px-4 py-3 text-slate-400">
                      {formatDateTime(l.timestamp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
