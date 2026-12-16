import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined);
  const [initialMeta, setInitialMeta] = useState(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    api('/auth/me')
      .then((data) => {
        if (!active) return;
        setInitialMeta(data.meta || null);
        setUser(data.user);
      })
      .catch(() => {
        if (!active) return;
        setInitialMeta(null);
        setUser(null);
      })
      .finally(() => active && setChecking(false));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      setInitialMeta(null);
      setUser(null);
    };
    window.addEventListener('lb:unauthorized', onUnauthorized);
    return () => window.removeEventListener('lb:unauthorized', onUnauthorized);
  }, []);

  const login = useCallback(async (username, password) => {
    const data = await api('/auth/login', { method: 'POST', body: { username, password } });
    setInitialMeta(data.meta || null);
    setUser(data.user);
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

  const has = useCallback(
    (permission) => {
      if (!user) return false;
      const list = user.permissions || [];
      return list.includes('*') || list.includes(permission);
    },
    [user],
  );

  const value = useMemo(
    () => ({ user, checking, initialMeta, login, logout, has, isAdmin: user?.role === 'admin' }),
    [user, checking, initialMeta, login, logout, has],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
