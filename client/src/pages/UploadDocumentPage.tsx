import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  Lock,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { getApiErrorMessage } from '../services/api';
import { vaultService } from '../services/vaultService';
import { OwnedDocument } from '../types/api';
import { formatBytes } from '../utils/formatters';

export function UploadDocumentPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [description, setDescription] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [uploadedDoc, setUploadedDoc] = useState<OwnedDocument | null>(null);

  const handleFileSelected = (file: File | null) => {
    setError(null);
    setUploadedDoc(null);
    setSelectedFile(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0] ?? null;
    if (file) handleFileSelected(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please select a file to upload.');
      return;
    }

    setUploading(true);
    setProgress(0);
    setError(null);
    try {
      const doc = await vaultService.uploadDocument(
        selectedFile,
        description,
        setProgress
      );
      setUploadedDoc(doc);
      setSelectedFile(null);
      setDescription('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      setError(getApiErrorMessage(err, 'Document upload failed'));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Upload Confidential Document</h1>
        <p className="mt-1 text-sm text-slate-400">
          Files are validated for magic-byte integrity, SHA-256 checksummed, stored in a
          private bucket under a random object key, and marked private by default.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-950/40 p-4 text-sm text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {uploadedDoc && (
        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-950/25 p-5">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
            <div className="min-w-0 flex-1">
              <h3 className="text-base font-semibold text-white">
                Uploaded &amp; Audited Successfully
              </h3>
              <p className="mt-1 text-xs text-slate-300">
                <strong className="text-white">{uploadedDoc.originalFilename}</strong> is
                now stored privately and locked to your ownership.
              </p>
              <div className="mt-3 grid gap-2 rounded-xl border border-emerald-500/20 bg-slate-950/60 p-3 font-mono text-xs text-slate-300">
                <div>Document ID: {uploadedDoc.id}</div>
                <div className="break-all">SHA-256: {uploadedDoc.checksumSha256}</div>
                <div>Visibility: PRIVATE (0 active shares)</div>
              </div>
              <div className="mt-4 flex flex-wrap gap-3">
                <Link
                  to={`/dashboard/shared-access?documentId=${uploadedDoc.id}`}
                  className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                >
                  Share Document
                </Link>
                <Link
                  to="/dashboard/documents"
                  className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                >
                  Go to My Documents
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="tv-glass space-y-5 rounded-2xl p-6">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`cursor-pointer rounded-2xl border-2 border-dashed p-10 text-center transition ${
            isDragging
              ? 'border-cyan-400 bg-cyan-500/10'
              : 'border-slate-700 bg-slate-950/50 hover:border-cyan-500/50 hover:bg-slate-900/60'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.md,.json,.docx"
            onChange={(e) => handleFileSelected(e.target.files?.[0] ?? null)}
          />
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-500/15 text-cyan-400 ring-1 ring-cyan-500/30">
            <FileUp className="h-6 w-6" />
          </div>
          <p className="mt-4 text-sm font-semibold text-white">
            {selectedFile ? selectedFile.name : 'Click to browse or drag & drop a file'}
          </p>
          <p className="mt-1.5 text-xs text-slate-400">
            {selectedFile
              ? `${formatBytes(selectedFile.size)} · ${selectedFile.type || 'Detected by server'}`
              : 'Supported: PDF, PNG, JPG, WEBP, TXT, CSV, MD, JSON, DOCX (max 10 MB default)'}
          </p>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-300">
            Optional Description
          </label>
          <textarea
            rows={3}
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Confidential context or classification note (max 500 characters)..."
            className="w-full rounded-xl border border-slate-700/90 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
          />
        </div>

        {uploading && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-slate-400">
              <span>Uploading &amp; verifying signature...</span>
              <span className="font-mono">{progress}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 pt-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Lock className="h-4 w-4 text-emerald-400" />
            <span>Private by default · 1 atomic UPLOAD audit event created</span>
          </div>

          <button
            type="submit"
            disabled={uploading || !selectedFile}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition hover:brightness-110 disabled:opacity-50"
          >
            <UploadCloud className="h-4 w-4" />
            {uploading ? 'Uploading...' : 'Upload to Private Vault'}
          </button>
        </div>
      </form>

      <div className="flex items-start gap-3 rounded-2xl border border-slate-800 bg-slate-900/50 p-4 text-xs text-slate-400">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
        <p>
          Uploads undergo binary signature checks on the backend. Executables, scripts,
          HTML, and disguised files whose contents do not match their declared type are
          automatically rejected.
        </p>
      </div>
    </div>
  );
}
