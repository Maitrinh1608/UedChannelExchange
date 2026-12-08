import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, type User } from '../lib/api';

export type AuthModalTab = 'login' | 'register';

export interface OpenAuthModalOptions {
  tab?: AuthModalTab;
  redirectTo?: string;
  onStudentSuccess?: (user: User) => void;
  triggerEl?: HTMLElement | null;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  setUser: (user: User | null) => void;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
  authModalOpen: boolean;
  authModalTab: AuthModalTab;
  authRedirectTo: string | null;
  openAuthModal: (options?: OpenAuthModalOptions) => void;
  setAuthModalTab: (tab: AuthModalTab) => void;
  closeAuthModal: (restoreFocus?: boolean) => void;
  consumeStudentSuccessCallback: () => ((user: User) => void) | null;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<AuthModalTab>('login');
  const [authRedirectTo, setAuthRedirectTo] = useState<string | null>(null);
  const onStudentSuccessRef = useRef<((user: User) => void) | null>(null);
  const triggerElRef = useRef<HTMLElement | null>(null);

  const refreshUser = useCallback(async () => {
    try {
      const res = await api.getMe();
      setUser(res.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const logout = useCallback(async () => {
    await api.logout().catch(() => undefined);
    setUser(null);
  }, []);

  const openAuthModal = useCallback((options?: OpenAuthModalOptions) => {
    triggerElRef.current =
      options?.triggerEl ??
      (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setAuthModalTab(options?.tab ?? 'login');
    setAuthRedirectTo(options?.redirectTo ?? null);
    onStudentSuccessRef.current = options?.onStudentSuccess ?? null;
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback((restoreFocus = true) => {
    setAuthModalOpen(false);
    setAuthRedirectTo(null);
    onStudentSuccessRef.current = null;
    if (restoreFocus && triggerElRef.current && triggerElRef.current.isConnected) {
      const el = triggerElRef.current;
      window.requestAnimationFrame(() => el.focus());
    }
    triggerElRef.current = null;
  }, []);

  const consumeStudentSuccessCallback = useCallback(() => {
    const cb = onStudentSuccessRef.current;
    onStudentSuccessRef.current = null;
    return cb;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        setUser,
        refreshUser,
        logout,
        authModalOpen,
        authModalTab,
        authRedirectTo,
        openAuthModal,
        setAuthModalTab,
        closeAuthModal,
        consumeStudentSuccessCallback,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
