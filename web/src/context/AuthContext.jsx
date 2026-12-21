import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined);
  const [initialMeta, setInitialMeta] = useState(null);
  const [checking, setChecking] = useState(true);
  const [bootError, setBootError] = useState(null);
  const [bootSlow, setBootSlow] = useState(false);
  const [bootAttempt, setBootAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setChecking(true);
    setBootError(null);
    setBootSlow(false);
    const slowTimer = setTimeout(() => {
      if (active) setBootSlow(true);
    }, 1600);

    api('/auth/me', { retry: true, timeout: 55_000, retryWindow: 180_000 })
      .then((data) => {
        if (!active) return;
        setInitialMeta(data.meta || null);
        setUser(data.user);
        setBootError(null);
      })
      .catch((err) => {
        if (!active) return;
        if (err?.status === 401 || err?.status === 403) {
          setInitialMeta(null);
          setUser(null);
          setBootError(null);
        } else {
          // Keep the boot screen on display instead of bouncing to login when
          // the database is merely slow to wake up.
          setInitialMeta(null);
          setUser(undefined);
          setBootError(err);
        }
      })
      .finally(() => {
        clearTimeout(slowTimer);
        if (active) {
          setChecking(false);
          setBootSlow(false);
        }
      });

    return () => {
      active = false;
      clearTimeout(slowTimer);
    };
  }, [bootAttempt]);

  useEffect(() => {
    const onUnauthorized = () => {
      setInitialMeta(null);
      setUser(null);
    };
    window.addEventListener('lb:unauthorized', onUnauthorized);
    return () => window.removeEventListener('lb:unauthorized', onUnauthorized);
  }, []);

  const login = useCallback(async (username, password) => {
    const data = await api('/auth/login', {
      method: 'POST',
      body: { username, password },
      retry: true,
      timeout: 55_000,
      retryWindow: 120_000,
    });
    setInitialMeta(data.meta || null);
    setUser(data.user);
    setBootError(null);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } finally {
      setInitialMeta(null);
      setUser(null);
    }
  }, []);

  const retryBoot = useCallback(() => {
    setBootError(null);
    setBootSlow(false);
    setChecking(true);
    setBootAttempt((value) => value + 1);
  }, []);

  const has = useCallback(
    (permission) => {
      if (!user) return false;
      const list = user.permissions || [];
      return list.includes('*') || list.includes(permission);
    },
    [user],
  );

  const value = useMemo(
    () => ({
      user,
      checking,
      initialMeta,
      login,
      logout,
      has,
      isAdmin: user?.role === 'admin',
      bootError,
      bootSlow,
      retryBoot,
    }),
    [user, checking, initialMeta, login, logout, has, bootError, bootSlow, retryBoot],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
