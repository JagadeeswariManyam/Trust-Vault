import axios from 'axios';
import { apiClient } from './api';
import {
  AdminDocumentItem,
  ApiFailure,
  ApiSuccess,
  AuditLogEntry,
  AuditPagination,
  AuditVerificationResult,
  DocumentShareRecord,
  OwnedDocument,
  RecipientCandidate,
  SharedDocument,
  SharePermission,
  User,
} from '../types/api';

export async function parseBlobApiError(
  err: unknown,
  fallback = 'Failed to retrieve document'
): Promise<{ code?: string; message: string; status?: number }> {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    const data = err.response?.data;
    if (data instanceof Blob) {
      try {
        const text = await data.text();
        const parsed = JSON.parse(text) as ApiFailure;
        if (parsed?.error?.message) {
          return { code: parsed.error.code, message: parsed.error.message, status };
        }
      } catch {
        // Ignore parse failure
      }
    }
    return {
      status,
      message:
        status === 403
          ? 'Access denied or revoked (HTTP 403)'
          : status === 404
            ? 'Document not found (HTTP 404)'
            : err.message || fallback,
    };
  }
  return { message: err instanceof Error ? err.message : fallback };
}

export const vaultService = {
  async listOwnedDocuments(params?: {
    search?: string;
    from?: string;
    to?: string;
  }): Promise<OwnedDocument[]> {
    const res = await apiClient.get<ApiSuccess<{ documents: OwnedDocument[] }>>(
      '/documents/owned',
      { params }
    );
    return res.data.data.documents;
  },

  async listSharedWithMe(): Promise<SharedDocument[]> {
    const res = await apiClient.get<ApiSuccess<{ documents: SharedDocument[] }>>(
      '/documents/shared'
    );
    return res.data.data.documents;
  },

  async uploadDocument(
    file: File,
    description: string,
    onProgress?: (percent: number) => void
  ): Promise<OwnedDocument> {
    const formData = new FormData();
    formData.append('file', file);
    if (description.trim()) {
      formData.append('description', description.trim());
    }
    const res = await apiClient.post<ApiSuccess<{ document: OwnedDocument }>>(
      '/documents/upload',
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (evt) => {
          if (evt.total && onProgress) {
            onProgress(Math.round((evt.loaded * 100) / evt.total));
          }
        },
      }
    );
    return res.data.data.document;
  },

  async deleteDocument(documentId: string): Promise<void> {
    await apiClient.delete(`/documents/${documentId}`);
  },

  async fetchPreviewBlob(documentId: string): Promise<{ blob: Blob; contentType: string }> {
    const res = await apiClient.get<Blob>(`/documents/${documentId}/view`, {
      responseType: 'blob',
      headers: {
        'Cache-Control': 'no-store',
        Pragma: 'no-cache',
      },
    });
    return {
      blob: res.data,
      contentType:
        (res.headers['content-type'] as string | undefined) ?? res.data.type,
    };
  },

  async downloadDocumentFile(documentId: string, filename: string): Promise<void> {
    const res = await apiClient.get<Blob>(`/documents/${documentId}/download`, {
      responseType: 'blob',
      headers: {
        'Cache-Control': 'no-store',
        Pragma: 'no-cache',
      },
    });

    const objectUrl = URL.createObjectURL(res.data);
    try {
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    } finally {
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    }
  },

  async searchUsers(emailPrefix: string): Promise<RecipientCandidate[]> {
    const res = await apiClient.get<ApiSuccess<{ users: RecipientCandidate[] }>>(
      '/users/search',
      { params: { email: emailPrefix } }
    );
    return res.data.data.users;
  },

  async listDocumentShares(documentId: string): Promise<DocumentShareRecord[]> {
    const res = await apiClient.get<ApiSuccess<{ shares: DocumentShareRecord[] }>>(
      `/shares/document/${documentId}`
    );
    return res.data.data.shares;
  },

  async grantShare(payload: {
    documentId: string;
    recipientEmail: string;
    permission: SharePermission;
  }): Promise<DocumentShareRecord> {
    const res = await apiClient.post<ApiSuccess<{ share: DocumentShareRecord }>>(
      '/shares',
      payload
    );
    return res.data.data.share;
  },

  async updateSharePermission(
    shareId: string,
    permission: SharePermission
  ): Promise<DocumentShareRecord> {
    const res = await apiClient.patch<ApiSuccess<{ share: DocumentShareRecord }>>(
      `/shares/${shareId}`,
      { permission }
    );
    return res.data.data.share;
  },

  async revokeShare(shareId: string): Promise<DocumentShareRecord> {
    const res = await apiClient.delete<ApiSuccess<{ share: DocumentShareRecord }>>(
      `/shares/${shareId}`
    );
    return res.data.data.share;
  },

  async getMyAuditLogs(params: {
    documentId?: string;
    action?: string;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  }): Promise<{ logs: AuditLogEntry[]; pagination: AuditPagination }> {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== '' && v !== undefined)
    );
    const res = await apiClient.get<
      ApiSuccess<{ logs: AuditLogEntry[]; pagination: AuditPagination }>
    >('/audit/my-documents', { params: cleanParams });
    return res.data.data;
  },

  async getDocumentAuditLogs(
    documentId: string,
    params: { page?: number; limit?: number; action?: string; from?: string; to?: string }
  ): Promise<{ logs: AuditLogEntry[]; pagination: AuditPagination }> {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== '' && v !== undefined)
    );
    const res = await apiClient.get<
      ApiSuccess<{ logs: AuditLogEntry[]; pagination: AuditPagination }>
    >(`/audit/document/${documentId}`, { params: cleanParams });
    return res.data.data;
  },

  async verifyAuditChain(): Promise<AuditVerificationResult> {
    const res = await apiClient.get<
      ApiSuccess<{ verification: AuditVerificationResult }>
    >('/audit/verify');
    return res.data.data.verification;
  },

  async adminListUsers(): Promise<User[]> {
    const res = await apiClient.get<ApiSuccess<{ users: User[] }>>('/admin/users');
    return res.data.data.users;
  },

  async adminListDocuments(): Promise<AdminDocumentItem[]> {
    const res = await apiClient.get<ApiSuccess<{ documents: AdminDocumentItem[] }>>(
      '/admin/documents'
    );
    return res.data.data.documents;
  },

  async adminListAuditLogs(params: {
    documentId?: string;
    action?: string;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  }): Promise<{ logs: AuditLogEntry[]; pagination: AuditPagination }> {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== '' && v !== undefined)
    );
    const res = await apiClient.get<
      ApiSuccess<{ logs: AuditLogEntry[]; pagination: AuditPagination }>
    >('/admin/audit', { params: cleanParams });
    return res.data.data;
  },
};
