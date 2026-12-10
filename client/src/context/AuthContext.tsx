import React, { useCallback, useEffect, useState } from 'react';
import { apiClient, ensureCsrfToken, setCsrfToken } from '../services/api';
import { ApiSuccess, User } from '../types/api';
import { AuthContext } from './AuthContextObject';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    try {
      const res = await apiClient.get<ApiSuccess<{ user: User; csrfToken: string }>>(
        '/auth/me'
      );
      setUser(res.data.data.user);
      setCsrfToken(res.data.data.csrfToken);
    } catch {
      setUser(null);
      await ensureCsrfToken().catch(() => {
        setCsrfToken(null);
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const login = useCallback(async (payload: { email: string; password: string }) => {
    const res = await apiClient.post<ApiSuccess<{ user: User; csrfToken: string }>>(
      '/auth/login',
      payload
    );
    setCsrfToken(res.data.data.csrfToken);
    setUser(res.data.data.user);
    return res.data.data.user;
  }, []);

  const register = useCallback(
    async (payload: {
      fullName: string;
      email: string;
      password: string;
      confirmPassword: string;
    }) => {
      const res = await apiClient.post<ApiSuccess<{ user: User; csrfToken: string }>>(
        '/auth/register',
        payload
      );
      setCsrfToken(res.data.data.csrfToken);
      setUser(res.data.data.user);
      return res.data.data.user;
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await apiClient.post('/auth/logout');
    } finally {
      setUser(null);
      setCsrfToken(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, isLoading, login, register, logout, refreshSession }}
    >
      {children}
    </AuthContext.Provider>
  );
}
