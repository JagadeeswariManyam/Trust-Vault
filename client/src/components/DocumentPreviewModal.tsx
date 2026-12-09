import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Eye,
  FileWarning,
  Lock,
  ShieldAlert,
  X,
} from 'lucide-react';
import { parseBlobApiError, vaultService } from '../services/vaultService';

interface DocumentPreviewModalProps {
  documentId: string | null;
  filename: string;
  mimeType: string;
  canDownload: boolean;
  onClose: () => void;
  onAccessDenied?: () => void;
}

export function DocumentPreviewModal({
  documentId,
  filename,
  mimeType,
  canDownload,
  onClose,
  onAccessDenied,
}: DocumentPreviewModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ code?: string; message: string; status?: number } | null>(
    null
  );
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [resolvedMime, setResolvedMime] = useState<string>(mimeType);
  const [downloading, setDownloading] = useState(false);
  const onAccessDeniedRef = useRef(onAccessDenied);

  useEffect(() => {
    onAccessDeniedRef.current = onAccessDenied;
  }, [onAccessDenied]);

  useEffect(() => {
    if (!documentId) return;

    let active = true;
    let createdUrl: string | null = null;

    setLoading(true);
    setError(null);
    setObjectUrl(null);
    setTextContent(null);

    vaultService
      .fetchPreviewBlob(documentId)
      .then(async ({ blob, contentType }) => {
        if (!active) return;
        const effectiveType = contentType || mimeType;
        setResolvedMime(effectiveType);

        if (
          effectiveType.startsWith('text/') ||
          effectiveType.includes('application/json')
        ) {
          const text = await blob.text();
          if (active) setTextContent(text);
        } else {
          createdUrl = URL.createObjectURL(blob);
          setObjectUrl(createdUrl);
        }
      })
      .catch(async (err) => {
        if (!active) return;
        const parsed = await parseBlobApiError(err, 'Unable to preview document');
        setError(parsed);
        if (parsed.status === 403 && onAccessDeniedRef.current) {
          onAccessDeniedRef.current();
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [documentId, mimeType]);

  if (!documentId) return null;

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await vaultService.downloadDocumentFile(documentId, filename);
    } catch (err) {
      const parsed = await parseBlobApiError(err, 'Download denied');
      setError(parsed);
      if (parsed.status === 403 && onAccessDeniedRef.current) {
        onAccessDeniedRef.current();
      }
    } finally {
      setDownloading(false);
    }
  };

  const isPdf = resolvedMime.includes('application/pdf');
  const isImage = resolvedMime.startsWith('image/');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="tv-glass flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 bg-slate-950/60 px-5 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/15 text-cyan-400 ring-1 ring-cyan-500/30">
              <Eye className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-white">{filename}</h3>
              <p className="font-mono text-xs text-slate-400">
                {resolvedMime} &middot;{' '}
                {canDownload ? 'VIEW + DOWNLOAD' : 'VIEW ONLY (Download blocked on server)'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {canDownload ? (
              <button
                type="button"
                onClick={handleDownload}
                disabled={downloading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {downloading ? 'Downloading...' : 'Download'}
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300">
                <Lock className="h-3.5 w-3.5" />
                Download Disabled (VIEW Only)
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 bg-slate-900 p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white"
              aria-label="Close preview"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Security Notice */}
        <div className="border-b border-slate-800/70 bg-slate-900/50 px-5 py-2 text-xs text-slate-400">
          Streamed dynamically from private storage after live database permission check (no-store).{' '}
          {!canDownload &&
            'Server enforces HTTP 403 on /download for VIEW-only recipients; local screen capture cannot be prevented by web browsers.'}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto bg-[#050911] p-5">
          {loading && (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-slate-400">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-cyan-500 border-t-transparent" />
              <p className="text-sm">Authorizing &amp; streaming encrypted storage object...</p>
            </div>
          )}

          {!loading && error && (
            <div className="mx-auto mt-12 max-w-lg rounded-2xl border border-rose-500/30 bg-rose-950/25 p-6 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400">
                {error.code === 'PREVIEW_UNSUPPORTED' ? (
                  <FileWarning className="h-6 w-6 text-amber-400" />
                ) : error.status === 403 ? (
                  <ShieldAlert className="h-6 w-6" />
                ) : (
                  <AlertCircle className="h-6 w-6" />
                )}
              </div>
              <h4 className="text-base font-semibold text-white">
                {error.code === 'PREVIEW_UNSUPPORTED'
                  ? 'Inline Preview Unavailable'
                  : error.status === 403
                    ? 'Access Refused by Server Policy'
                    : 'Preview Failed'}
              </h4>
              <p className="mt-2 text-sm text-slate-300">{error.message}</p>
            </div>
          )}

          {!loading && !error && textContent !== null && (
            <pre className="whitespace-pre-wrap break-words rounded-xl border border-slate-800 bg-slate-950/80 p-5 font-mono text-xs leading-relaxed text-slate-200 select-text">
              {textContent}
            </pre>
          )}

          {!loading && !error && objectUrl && isImage && (
            <div
              className="flex h-full items-center justify-center"
              onContextMenu={!canDownload ? (e) => e.preventDefault() : undefined}
            >
              <img
                src={objectUrl}
                alt={filename}
                className="max-h-full max-w-full rounded-xl border border-slate-800 object-contain shadow-lg"
                draggable={canDownload}
              />
            </div>
          )}

          {!loading && !error && objectUrl && isPdf && (
            <iframe
              src={`${objectUrl}#toolbar=${canDownload ? 1 : 0}&navpanes=0`}
              title={filename}
              className="h-full w-full rounded-xl border border-slate-800 bg-white"
            />
          )}
        </div>
      </div>
    </div>
  );
}
