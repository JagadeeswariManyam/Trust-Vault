import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { ApiFailure } from '../types/api';

const rawApiUrl = (import.meta.env.VITE_API_URL as string | undefined)?.trim() ?? '';
const normalizedBase = rawApiUrl.replace(/\/+$/, '');
const isVercelHost =
  typeof window !== 'undefined' && window.location.hostname.endsWith('.vercel.app');

// On Vercel, route through the same-origin /api rewrite in vercel.json so
// session cookies remain first-party even when third-party cookies are blocked (e.g. Incognito).
export const API_BASE_URL =
  isVercelHost || !normalizedBase ? '/api' : `${normalizedBase}/api`;

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

let currentCsrfToken: string | null = null;
let csrfInFlight: Promise<string> | null = null;

export function setCsrfToken(token: string | null): void {
  currentCsrfToken = token;
}

export async function fetchCsrfToken(): Promise<string> {
  if (!csrfInFlight) {
    csrfInFlight = axios
      .get<{ success: true; data: { csrfToken: string } }>(
        `${API_BASE_URL}/auth/csrf-token`,
        { withCredentials: true }
      )
      .then((res) => {
        const token = res.data?.data?.csrfToken;
        if (!token || typeof token !== 'string') {
          throw new Error('Failed to initialize CSRF token');
        }
        currentCsrfToken = token;
        return token;
      })
      .finally(() => {
        csrfInFlight = null;
      });
  }
  return csrfInFlight;
}

export async function ensureCsrfToken(): Promise<string> {
  if (currentCsrfToken) {
    return currentCsrfToken;
  }
  return fetchCsrfToken();
}

const MUTATING_METHODS = new Set(['post', 'put', 'patch', 'delete']);

apiClient.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  const method = (config.method ?? 'get').toLowerCase();
  if (MUTATING_METHODS.has(method)) {
    const token = await ensureCsrfToken();
    config.headers.set('X-CSRF-Token', token);
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiFailure>) => {
    const originalConfig = error.config as
      | (InternalAxiosRequestConfig & { _csrfRetried?: boolean })
      | undefined;
    const errorCode = error.response?.data?.error?.code;

    if (
      error.response?.status === 403 &&
      errorCode === 'CSRF_TOKEN_INVALID' &&
      originalConfig &&
      !originalConfig._csrfRetried
    ) {
      originalConfig._csrfRetried = true;
      currentCsrfToken = null;
      const freshToken = await fetchCsrfToken();
      originalConfig.headers.set('X-CSRF-Token', freshToken);
      return apiClient(originalConfig);
    }

    return Promise.reject(error);
  }
);

export function getApiErrorMessage(err: unknown, fallback = 'Operation failed'): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as ApiFailure | undefined;
    if (data?.error?.details && data.error.details.length > 0) {
      return data.error.details.map((d) => d.message).join('. ');
    }
    if (data?.error?.message) {
      return data.error.message;
    }
    if (err.response?.status === 403) {
      return 'Access denied: you do not have permission for this operation.';
    }
    if (err.response?.status === 401) {
      return 'Your session has expired. Please sign in again.';
    }
    return err.message || fallback;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return fallback;
}

export function getApiErrorCode(err: unknown): string | undefined {
  if (axios.isAxiosError(err)) {
    return (err.response?.data as ApiFailure | undefined)?.error?.code;
  }
  return undefined;
}
