import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { apiRequest, getStoredToken, registerUnauthorizedHandler, setStoredToken } from './api';
import type { AuthResponse, AuthUser } from './types';

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  isLoading: boolean;
  loginWithResponse: (res: AuthResponse) => void;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(getStoredToken()));

  const logout = useCallback(() => {
    setStoredToken(null);
    setToken(null);
    setUser(null);
    setIsLoading(false);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    return registerUnauthorizedHandler(logout);
  }, [logout]);

  const refreshUser = useCallback(async () => {
    const activeToken = getStoredToken();
    if (!activeToken) {
      setUser(null);
      setIsLoading(false);
      return;
    }

    try {
      const profile = await apiRequest<AuthUser>('/auth/me', { token: activeToken });
      setUser(profile);
      setToken(activeToken);
    } catch {
      logout();
    } finally {
      setIsLoading(false);
    }
  }, [logout]);

  useEffect(() => {
    const activeToken = getStoredToken();
    if (!activeToken) return;

    let cancelled = false;
    apiRequest<AuthUser>('/auth/me', { token: activeToken })
      .then((profile) => {
        if (!cancelled) {
          setUser(profile);
          setToken(activeToken);
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStoredToken(null);
          setToken(null);
          setUser(null);
          setIsLoading(false);
          queryClient.clear();
        }
      });

    return () => {
      cancelled = true;
    };
  }, [queryClient]);

  const loginWithResponse = useCallback(
    (res: AuthResponse) => {
      queryClient.clear();
      setStoredToken(res.accessToken);
      setToken(res.accessToken);
      setUser(res.user);
      setIsLoading(false);
    },
    [queryClient],
  );

  return (
    <AuthContext.Provider
      value={{ user, token, isLoading, loginWithResponse, logout, refreshUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
