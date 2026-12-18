import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from './AuthContext.jsx';

const MetaContext = createContext(null);

export function MetaProvider({ children }) {
  const { user, initialMeta } = useAuth();
  const [meta, setMeta] = useState(initialMeta || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const defaultMeta = useRef(initialMeta || null);
  const optionsRef = useRef({});
  const optionsInflight = useRef({});
  const [options, setOptions] = useState({});
  const [shortcuts, setShortcuts] = useState(initialMeta?.shortcuts || []);

  const loadMeta = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api('/meta', { ttl: 30_000 });
      setMeta(data);
      setShortcuts(data.shortcuts || []);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) {
      defaultMeta.current = null;
      setMeta(null);
      setShortcuts([]);
      optionsRef.current = {};
      optionsInflight.current = {};
      setOptions({});
      return;
    }
    if (initialMeta) {
      defaultMeta.current = initialMeta;
      setMeta(initialMeta);
      setShortcuts(initialMeta.shortcuts || []);
      return;
    }
    if (defaultMeta.current === initialMeta) loadMeta();
  }, [user, initialMeta, loadMeta]);

  const resourceMap = useMemo(() => {
    const map = {};
    for (const resource of meta?.resources || []) map[resource.key] = resource;
    return map;
  }, [meta]);

  const getResource = useCallback((key) => resourceMap[key] || null, [resourceMap]);

  const loadOptions = useCallback(async (ref) => {
    if (optionsRef.current[ref]) return optionsRef.current[ref];
    if (optionsInflight.current[ref]) return optionsInflight.current[ref];
    const request = api(`/options/${ref}`, { ttl: 300_000 })
      .then((data) => {
        optionsRef.current[ref] = data.options;
        setOptions({ ...optionsRef.current });
        return data.options;
      })
      .finally(() => {
        delete optionsInflight.current[ref];
      });
    optionsInflight.current[ref] = request;
    return request;
  }, []);

  const createOption = useCallback(async (ref, title) => {
    const option = await api(`/options/${ref}`, { method: 'POST', body: { title } });
    const current = optionsRef.current[ref] || [];
    if (!current.some((o) => o.id === option.id)) {
      optionsRef.current[ref] = [...current, option].sort((a, b) =>
        String(a.label).localeCompare(String(b.label)),
      );
      setOptions({ ...optionsRef.current });
    }
    return option;
  }, []);

  const refreshShortcuts = useCallback(async () => {
    try {
      const data = await api('/shortcuts');
      setShortcuts(data.shortcuts || []);
      return data.shortcuts || [];
    } catch {
      return null;
    }
  }, []);

  const value = useMemo(
    () => ({
      meta,
      loading,
      error,
      resources: meta?.resources || [],
      getResource,
      options,
      loadOptions,
      createOption,
      refreshMeta: loadMeta,
      refreshShortcuts,
      shortcuts,
      settings: meta?.settings || {},
      company: meta?.company || null,
    }),
    [
      meta,
      loading,
      error,
      getResource,
      options,
      loadOptions,
      createOption,
      loadMeta,
      refreshShortcuts,
      shortcuts,
    ],
  );

  return <MetaContext.Provider value={value}>{children}</MetaContext.Provider>;
}

export function useMeta() {
  const ctx = useContext(MetaContext);
  if (!ctx) throw new Error('useMeta must be used inside MetaProvider');
  return ctx;
}
