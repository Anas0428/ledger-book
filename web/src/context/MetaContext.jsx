import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from './AuthContext.jsx';

const MetaContext = createContext(null);

export function MetaProvider({ children }) {
  const { user } = useAuth();
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const optionsRef = useRef({});
  const [options, setOptions] = useState({});

  const loadMeta = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api('/meta');
      setMeta(data);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) loadMeta();
    else {
      setMeta(null);
      optionsRef.current = {};
      setOptions({});
    }
  }, [user, loadMeta]);

  const resourceMap = useMemo(() => {
    const map = {};
    for (const resource of meta?.resources || []) map[resource.key] = resource;
    return map;
  }, [meta]);

  const getResource = useCallback((key) => resourceMap[key] || null, [resourceMap]);

  const loadOptions = useCallback(async (ref) => {
    if (optionsRef.current[ref]) return optionsRef.current[ref];
    const data = await api(`/options/${ref}`);
    optionsRef.current[ref] = data.options;
    setOptions({ ...optionsRef.current });
    return data.options;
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
      settings: meta?.settings || {},
      company: meta?.company || null,
    }),
    [meta, loading, error, getResource, options, loadOptions, createOption, loadMeta],
  );

  return <MetaContext.Provider value={value}>{children}</MetaContext.Provider>;
}

export function useMeta() {
  const ctx = useContext(MetaContext);
  if (!ctx) throw new Error('useMeta must be used inside MetaProvider');
  return ctx;
}
