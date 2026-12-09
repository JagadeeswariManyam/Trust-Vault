import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  Download,
  Eye,
  FileText,
  History,
  Lock,
  Search,
  Share2,
  Trash2,
  UploadCloud,
  Users,
} from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { DocumentPreviewModal } from '../components/DocumentPreviewModal';
import { getApiErrorMessage } from '../services/api';
import { parseBlobApiError, vaultService } from '../services/vaultService';
import { OwnedDocument } from '../types/api';
import { formatBytes, formatShortDate, truncateHash } from '../utils/formatters';

export function MyDocumentsPage() {
  const [documents, setDocuments] = useState<OwnedDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [previewDoc, setPreviewDoc] = useState<OwnedDocument | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OwnedDocument | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await vaultService.listOwnedDocuments({
        search: search.trim() || undefined,
        from: fromDate || undefined,
        to: toDate || undefined,
      });
      setDocuments(list);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load your documents'));
    } finally {
      setLoading(false);
    }
  }, [search, fromDate, toDate]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadDocuments();
    }, 200);
    return () => clearTimeout(timer);
  }, [loadDocuments]);

  const handleDownload = async (doc: OwnedDocument) => {
    try {
      await vaultService.downloadDocumentFile(doc.id, doc.originalFilename);
    } catch (err) {
      const parsed = await parseBlobApiError(err, 'Download failed');
      setError(parsed.message);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await vaultService.deleteDocument(deleteTarget.id);
      setDeleteTarget(null);
      await loadDocuments();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to delete document'));
    } finally {
      setDeleting(false);
    }
  };

  const applyDatePreset = (days: number | null) => {
    if (days === null) {
      setFromDate('');
      setToDate('');
      return;
    }
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - days);
    setFromDate(start.toISOString().slice(0, 10));
    setToDate(end.toISOString().slice(0, 10));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">My Documents</h1>
          <p className="mt-1 text-sm text-slate-400">
            Confidential files owned by you. Every newly uploaded file is private until
            explicitly shared.
          </p>
        </div>
        <Link
          to="/dashboard/upload"
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition hover:brightness-110"
        >
          <UploadCloud className="h-4 w-4" />
          Upload New Document
        </Link>
      </div>

      {/* Filters */}
      <div className="tv-glass rounded-2xl p-4">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by filename..."
              className="w-full rounded-xl border border-slate-700/90 bg-slate-950/70 py-2.5 pl-10 pr-3.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2 md:col-span-4">
            <Calendar className="h-4 w-4 shrink-0 text-slate-500" />
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              aria-label="Upload date from"
              className="w-full rounded-xl border border-slate-700/90 bg-slate-950/70 px-3 py-2 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
            />
            <span className="text-xs text-slate-500">to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              aria-label="Upload date to"
              className="w-full rounded-xl border border-slate-700/90 bg-slate-950/70 px-3 py-2 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-1.5 md:col-span-3">
            {[
              { label: 'All', days: null },
              { label: 'Today', days: 0 },
              { label: '7d', days: 7 },
              { label: '30d', days: 30 },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyDatePreset(preset.days)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-cyan-500/40 hover:text-white"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/40 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Documents List */}
      <div className="tv-glass overflow-hidden rounded-2xl">
        {loading ? (
          <div className="p-12 text-center text-sm text-slate-400">
            Loading owned documents...
          </div>
        ) : documents.length === 0 ? (
          <div className="p-12 text-center">
            <FileText className="mx-auto h-10 w-10 text-slate-600" />
            <h3 className="mt-3 text-base font-semibold text-white">No documents found</h3>
            <p className="mt-1 text-sm text-slate-400">
              Upload your first document or adjust your search and date filters.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/50 text-xs uppercase tracking-wider text-slate-400">
                  <th className="px-5 py-3.5 font-medium">Document</th>
                  <th className="px-5 py-3.5 font-medium">Type &amp; Size</th>
                  <th className="px-5 py-3.5 font-medium">Sharing Status</th>
                  <th className="px-5 py-3.5 font-medium">Uploaded</th>
                  <th className="px-5 py-3.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {documents.map((doc) => (
                  <tr
                    key={doc.id}
                    className="transition-colors duration-150 hover:bg-blue-950/30"
                  >
                    <td className="px-5 py-4">
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/15 text-cyan-400 ring-1 ring-blue-500/30">
                          <FileText className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-white">
                            {doc.originalFilename}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                            SHA-256: {truncateHash(doc.checksumSha256, 10, 8)}
                          </p>
                          {doc.description && (
                            <p className="mt-1 text-xs text-slate-400 line-clamp-1">
                              {doc.description}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="px-5 py-4">
                      <span className="inline-flex rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-xs font-medium text-slate-200 uppercase">
                        {doc.extension.replace('.', '')}
                      </span>
                      <p className="mt-1 text-xs text-slate-400">
                        {formatBytes(doc.sizeBytes)}
                      </p>
                    </td>

                    <td className="px-5 py-4">
                      {doc.activeShareCount > 0 ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-xs font-medium text-cyan-300">
                          <Users className="h-3.5 w-3.5" />
                          Shared ({doc.activeShareCount})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300">
                          <Lock className="h-3.5 w-3.5 text-slate-400" />
                          Private
                        </span>
                      )}
                    </td>

                    <td className="px-5 py-4 text-xs text-slate-400">
                      {formatShortDate(doc.createdAt)}
                    </td>

                    <td className="px-5 py-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc(doc)}
                          title="Preview document"
                          className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-300"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDownload(doc)}
                          title="Download document"
                          className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 transition hover:border-blue-500/40 hover:text-blue-300"
                        >
                          <Download className="h-4 w-4" />
                        </button>
                        <Link
                          to={`/dashboard/shared-access?documentId=${doc.id}`}
                          title="Manage sharing & permissions"
                          className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-300"
                        >
                          <Share2 className="h-4 w-4" />
                        </Link>
                        <Link
                          to={`/dashboard/audit?documentId=${doc.id}`}
                          title="View document audit log"
                          className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 transition hover:border-indigo-500/40 hover:text-indigo-300"
                        >
                          <History className="h-4 w-4" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(doc)}
                          title="Delete document"
                          className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-rose-400 transition hover:border-rose-500/40 hover:bg-rose-500/10"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <DocumentPreviewModal
        documentId={previewDoc?.id ?? null}
        filename={previewDoc?.originalFilename ?? ''}
        mimeType={previewDoc?.mimeType ?? ''}
        canDownload
        onClose={() => setPreviewDoc(null)}
      />

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Confidential Document"
        description={`Deleting "${deleteTarget?.originalFilename}" immediately revokes all active shares, removes the file from private storage, and records a DELETE audit entry. This cannot be undone.`}
        confirmLabel="Delete Document"
        isSubmitting={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
