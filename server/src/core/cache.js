const store = new Map();

/** Short-lived in-process cache for read-mostly metadata. */
export function cached(key, ttlMs, load) {
  const hit = store.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.promise;
  const promise = load().catch((error) => {
    if (store.get(key)?.promise === promise) store.delete(key);
    throw error;
  });
  store.set(key, { promise, expiresAt: Date.now() + ttlMs });
  return promise;
}

export function invalidateCache(prefix) {
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) store.delete(key);
  }
}

export function invalidateMetaCache() {
  invalidateCache('meta:');
  invalidateCache('options:');
}
