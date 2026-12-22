import { useCallback, useEffect, useMemo, useRef } from 'react';

/**
 * Tracks object URLs created via URL.createObjectURL and keeps temporary in-memory
 * Blob/File references for recently picked local tracks so they can be promoted
 * into IndexedDB offline storage upon reaching 3 valid plays or manual Pin.
 */
export function useLocalBlobs() {
  const urlsRef = useRef<Set<string>>(new Set());
  const filesRef = useRef<Map<string, Blob>>(new Map());

  const create = useCallback((file: Blob, cacheKey?: string): string => {
    const url = URL.createObjectURL(file);
    urlsRef.current.add(url);
    if (cacheKey) filesRef.current.set(cacheKey, file);
    return url;
  }, []);

  const getFile = useCallback((cacheKey: string | undefined): Blob | undefined => {
    if (!cacheKey) return undefined;
    return filesRef.current.get(cacheKey);
  }, []);

  const revoke = useCallback((url: string | undefined): void => {
    if (!url || !url.startsWith('blob:')) return;
    if (urlsRef.current.delete(url)) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }
  }, []);

  const revokeAll = useCallback((): void => {
    for (const url of urlsRef.current) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }
    urlsRef.current.clear();
  }, []);

  useEffect(() => revokeAll, [revokeAll]);

  return useMemo(() => ({ create, getFile, revoke, revokeAll }), [create, getFile, revoke, revokeAll]);
}
