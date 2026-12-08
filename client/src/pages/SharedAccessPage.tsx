import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Search,
  Share2,
  ShieldOff,
  UserPlus,
} from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { getApiErrorMessage } from '../services/api';
import { vaultService } from '../services/vaultService';
import {
  DocumentShareRecord,
  OwnedDocument,
  RecipientCandidate,
  SharePermission,
} from '../types/api';
import { formatDateTime } from '../utils/formatters';

export function SharedAccessPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialDocId = searchParams.get('documentId') ?? '';

  const [ownedDocs, setOwnedDocs] = useState<OwnedDocument[]>([]);
  const [selectedDocId, setSelectedDocId] = useState(initialDocId);
  const [shares, setShares] = useState<DocumentShareRecord[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [loadingShares, setLoadingShares] = useState(false);

  const [emailInput, setEmailInput] = useState('');
  const [candidates, setCandidates] = useState<RecipientCandidate[]>([]);
  const [permission, setPermission] = useState<SharePermission>('VIEW');
  const [submitting, setSubmitting] = useState(false);

  const [revokeTarget, setRevokeTarget] = useState<DocumentShareRecord | null>(null);
  const [revoking, setRevoking] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    vaultService
      .listOwnedDocuments()
      .then((docs) => {
        setOwnedDocs(docs);
        if (!selectedDocId && docs.length > 0) {
          setSelectedDocId(docs[0].id);
        }
      })
      .catch((err) => setError(getApiErrorMessage(err, 'Failed to load owned documents')))
      .finally(() => setLoadingDocs(false));
  }, [selectedDocId]);

  const loadShares = useCallback(async (docId: string) => {
    if (!docId) {
      setShares([]);
      return;
    }
    setLoadingShares(true);
    setError(null);
    try {
      const list = await vaultService.listDocumentShares(docId);
      setShares(list);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load document sharing records'));
    } finally {
      setLoadingShares(false);
    }
  }, []);

  useEffect(() => {
    if (selectedDocId) {
      setSearchParams({ documentId: selectedDocId }, { replace: true });
      void loadShares(selectedDocId);
    }
  }, [selectedDocId, loadShares, setSearchParams]);

  // Debounced user email search
  useEffect(() => {
    const q = emailInput.trim();
    if (q.length < 3) {
      setCandidates([]);
      return;
    }
    const timer = setTimeout(() => {
      vaultService
        .searchUsers(q)
        .then(setCandidates)
        .catch(() => setCandidates([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [emailInput]);

  const handleGrantShare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDocId) return;
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      await vaultService.grantShare({
        documentId: selectedDocId,
        recipientEmail: emailInput.trim().toLowerCase(),
        permission,
      });
      setEmailInput('');
      setCandidates([]);
      setSuccessMsg('Access granted and recorded in the audit ledger.');
      await loadShares(selectedDocId);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to grant access'));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePermissionChange = async (
    share: DocumentShareRecord,
    nextPerm: SharePermission
  ) => {
    if (share.permission === nextPerm) return;
    setError(null);
    setSuccessMsg(null);
    try {
      await vaultService.updateSharePermission(share.id, nextPerm);
      setSuccessMsg(
        `Updated permission for ${share.recipient?.email ?? 'recipient'} to ${nextPerm}.`
      );
      await loadShares(selectedDocId);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to change permission'));
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await vaultService.revokeShare(revokeTarget.id);
      setRevokeTarget(null);
      setSuccessMsg(
        'Access revoked immediately. Subsequent recipient requests will receive HTTP 403.'
      );
      await loadShares(selectedDocId);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to revoke access'));
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Shared Access &amp; Revocation</h1>
        <p className="mt-1 text-sm text-slate-400">
          Grant granular VIEW or DOWNLOAD permissions, modify active access, or revoke a
          recipient immediately.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-950/40 p-4 text-sm text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-950/30 p-4 text-sm text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Document Picker & Grant Form */}
      <div className="tv-glass rounded-2xl p-6">
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-300">
              Select Owned Document
            </label>
            <select
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              disabled={loadingDocs || ownedDocs.length === 0}
              className="w-full rounded-xl border border-slate-700/90 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
            >
              {ownedDocs.length === 0 ? (
                <option value="">No owned documents available</option>
              ) : (
                ownedDocs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.originalFilename}
                  </option>
                ))
              )}
            </select>
          </div>

          <form onSubmit={handleGrantShare} className="grid gap-4 sm:grid-cols-12 lg:col-span-8">
            <div className="relative sm:col-span-6">
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-300">
                Recipient Email
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                <input
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="Search registered user email..."
                  className="w-full rounded-xl border border-slate-700/90 bg-slate-950/80 py-2.5 pl-10 pr-3.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>
              {candidates.length > 0 && (
                <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-xl">
                  {candidates.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setEmailInput(c.email);
                        setCandidates([]);
                      }}
                      className="flex w-full items-center justify-between px-3.5 py-2 text-left text-xs hover:bg-slate-800"
                    >
                      <span className="font-medium text-white">{c.fullName}</span>
                      <span className="font-mono text-cyan-300">{c.email}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="sm:col-span-3">
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-300">
                Permission
              </label>
              <select
                value={permission}
                onChange={(e) => setPermission(e.target.value as SharePermission)}
                className="w-full rounded-xl border border-slate-700/90 bg-slate-950/80 px-3 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
              >
                <option value="VIEW">VIEW (Preview Only)</option>
                <option value="DOWNLOAD">DOWNLOAD (Preview + Save)</option>
              </select>
            </div>

            <div className="flex items-end sm:col-span-3">
              <button
                type="submit"
                disabled={submitting || !selectedDocId || !emailInput.trim()}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition hover:brightness-110 disabled:opacity-50"
              >
                <UserPlus className="h-4 w-4" />
                {submitting ? 'Granting...' : 'Grant'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Recipients Table */}
      <div className="tv-glass overflow-hidden rounded-2xl">
        <div className="border-b border-slate-800 px-5 py-4">
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Share2 className="h-4 w-4 text-cyan-400" />
            Recipients &amp; Permission History
          </h2>
        </div>

        {loadingShares ? (
          <div className="p-10 text-center text-sm text-slate-400">
            Loading recipient permissions...
          </div>
        ) : shares.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            No sharing records exist for this document yet. It remains completely private.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/50 text-xs uppercase tracking-wider text-slate-400">
                  <th className="px-5 py-3 font-medium">Recipient</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Permission</th>
                  <th className="px-5 py-3 font-medium">Granted</th>
                  <th className="px-5 py-3 font-medium">Revoked</th>
                  <th className="px-5 py-3 text-right font-medium">Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {shares.map((share) => {
                  const isActive = share.status === 'ACTIVE';
                  return (
                    <tr key={share.id} className="hover:bg-slate-900/40">
                      <td className="px-5 py-4">
                        <p className="font-medium text-white">
                          {share.recipient?.fullName ?? 'Unknown User'}
                        </p>
                        <p className="font-mono text-xs text-slate-400">
                          {share.recipient?.email}
                        </p>
                      </td>
                      <td className="px-5 py-4">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold ${
                            isActive
                              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                              : 'border-rose-500/35 bg-rose-500/10 text-rose-300'
                          }`}
                        >
                          {share.status}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        {isActive ? (
                          <select
                            value={share.permission}
                            onChange={(e) =>
                              void handlePermissionChange(
                                share,
                                e.target.value as SharePermission
                              )
                            }
                            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none"
                          >
                            <option value="VIEW">VIEW</option>
                            <option value="DOWNLOAD">DOWNLOAD</option>
                          </select>
                        ) : (
                          <span className="font-mono text-xs text-slate-500">
                            {share.permission}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-400">
                        {formatDateTime(share.grantedAt)}
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-400">
                        {share.revokedAt ? formatDateTime(share.revokedAt) : '—'}
                      </td>
                      <td className="px-5 py-4 text-right">
                        {isActive ? (
                          <button
                            type="button"
                            onClick={() => setRevokeTarget(share)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20"
                          >
                            <ShieldOff className="h-3.5 w-3.5" />
                            Revoke Now
                          </button>
                        ) : (
                          <span className="text-xs text-slate-600">Revoked</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={Boolean(revokeTarget)}
        title="Revoke Document Access Immediately"
        description={`Revoking ${revokeTarget?.recipient?.email ?? 'this user'} immediately invalidates every active session path, API route, and previously opened document ID for them.`}
        confirmLabel="Revoke Access"
        isSubmitting={revoking}
        onConfirm={() => void handleConfirmRevoke()}
        onCancel={() => setRevokeTarget(null)}
      />
    </div>
  );
}
