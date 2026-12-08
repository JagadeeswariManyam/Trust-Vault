import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Download,
  Eye,
  FileText,
  Lock,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { DocumentPreviewModal } from '../components/DocumentPreviewModal';
import { getApiErrorMessage } from '../services/api';
import { parseBlobApiError, vaultService } from '../services/vaultService';
import { SharedDocument } from '../types/api';
import { formatBytes, formatDateTime } from '../utils/formatters';

export function SharedWithMePage() {
  const [documents, setDocuments] = useState<SharedDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<SharedDocument | null>(null);

  const loadShared = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await vaultService.listSharedWithMe();
      setDocuments(items);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load shared documents'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadShared();
  }, [loadShared]);

  const handleDownload = async (doc: SharedDocument) => {
    setError(null);
    try {
      await vaultService.downloadDocumentFile(doc.documentId, doc.originalFilename);
    } catch (err) {
      const parsed = await parseBlobApiError(err, 'Download denied');
      setError(parsed.message);
      if (parsed.status === 403) {
        void loadShared();
      }
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Shared With Me</h1>
          <p className="mt-1 text-sm text-slate-400">
            Documents actively shared with your account. Every preview and download is
            authorized on the server against live database permissions.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadShared()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-cyan-500/40 hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh From Server
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-950/40 p-4 text-sm text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      <div className="tv-glass overflow-hidden rounded-2xl">
        {loading ? (
          <div className="p-12 text-center text-sm text-slate-400">
            Checking active document shares...
          </div>
        ) : documents.length === 0 ? (
          <div className="p-12 text-center">
            <ShieldCheck className="mx-auto h-10 w-10 text-slate-600" />
            <h3 className="mt-3 text-base font-semibold text-white">
              No active shared documents
            </h3>
            <p className="mt-1 text-sm text-slate-400">
              When another user shares a document with you, it will appear here according to
              your granted permission level.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/50 text-xs uppercase tracking-wider text-slate-400">
                  <th className="px-5 py-3.5 font-medium">Document</th>
                  <th className="px-5 py-3.5 font-medium">Owner</th>
                  <th className="px-5 py-3.5 font-medium">Permission</th>
                  <th className="px-5 py-3.5 font-medium">Shared On</th>
                  <th className="px-5 py-3.5 text-right font-medium">Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {documents.map((doc) => {
                  const canDownload = doc.permission === 'DOWNLOAD';
                  return (
                    <tr key={doc.shareId} className="transition hover:bg-slate-900/40">
                      <td className="px-5 py-4">
                        <div className="flex items-start gap-3">
                          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400 ring-1 ring-cyan-500/30">
                            <FileText className="h-4 w-4" />
                          </div>
                          <div>
                            <p className="font-semibold text-white">
                              {doc.originalFilename}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-400">
                              {doc.extension.replace('.', '').toUpperCase()} &middot;{' '}
                              {formatBytes(doc.sizeBytes)}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-5 py-4">
                        <p className="font-medium text-slate-200">
                          {doc.owner?.fullName ?? 'Unknown'}
                        </p>
                        <p className="font-mono text-xs text-slate-400">
                          {doc.owner?.email}
                        </p>
                      </td>

                      <td className="px-5 py-4">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-xs font-semibold ${
                            canDownload
                              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                              : 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                          }`}
                        >
                          {canDownload ? (
                            <Download className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                          {doc.permission}
                        </span>
                      </td>

                      <td className="px-5 py-4 text-xs text-slate-400">
                        {formatDateTime(doc.grantedAt)}
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setPreviewDoc(doc)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-cyan-500/40 hover:text-cyan-300"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Preview
                          </button>

                          {canDownload ? (
                            <button
                              type="button"
                              onClick={() => void handleDownload(doc)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-500"
                            >
                              <Download className="h-3.5 w-3.5" />
                              Download
                            </button>
                          ) : (
                            <span
                              title="Server enforces VIEW-only policy (HTTP 403 on download)"
                              className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-1.5 text-xs text-slate-500"
                            >
                              <Lock className="h-3.5 w-3.5" />
                              View Only
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <DocumentPreviewModal
        documentId={previewDoc?.documentId ?? null}
        filename={previewDoc?.originalFilename ?? ''}
        mimeType={previewDoc?.mimeType ?? ''}
        canDownload={previewDoc?.permission === 'DOWNLOAD'}
        onClose={() => setPreviewDoc(null)}
        onAccessDenied={() => void loadShared()}
      />
    </div>
  );
}
