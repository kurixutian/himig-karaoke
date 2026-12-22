export const OFFLINE_MEDIA_DB_NAME = 'himig_ktv_media_cache_v1';
export const OFFLINE_MEDIA_STORE = 'blobs';
export const OFFLINE_MEDIA_MAX_BYTES = 250 * 1024 * 1024; // 250 MiB

export interface OfflineMediaRecord {
  key: string;
  title: string;
  mimeType: string;
  sizeBytes: number;
  blob: Blob;
  updatedAt: number;
  lastAccessedAt: number;
}

export interface OfflineCacheMeta {
  key: string;
  sizeBytes: number;
  lastAccessedAt: number;
}

export interface OfflineCacheSummary {
  totalBytes: number;
  maxBytes: number;
  count: number;
  keys: string[];
}

export function selectLruEvictions(
  entries: readonly OfflineCacheMeta[],
  incomingBytes: number,
  maxBytes: number = OFFLINE_MEDIA_MAX_BYTES,
): string[] {
  const safeIncoming = Math.max(0, incomingBytes);
  let total = entries.reduce((sum, e) => sum + Math.max(0, e.sizeBytes), 0);
  if (total + safeIncoming <= maxBytes) return [];

  const sorted = [...entries].sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);
  const evict: string[] = [];
  for (const item of sorted) {
    if (total + safeIncoming <= maxBytes) break;
    evict.push(item.key);
    total -= Math.max(0, item.sizeBytes);
  }
  return evict;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(OFFLINE_MEDIA_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(OFFLINE_MEDIA_STORE)) {
          db.createObjectStore(OFFLINE_MEDIA_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readAllMeta(db: IDBDatabase): Promise<OfflineCacheMeta[]> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(OFFLINE_MEDIA_STORE, 'readonly');
      const store = tx.objectStore(OFFLINE_MEDIA_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as OfflineMediaRecord[] | undefined) ?? [];
        resolve(rows.map((r) => ({ key: r.key, sizeBytes: r.sizeBytes, lastAccessedAt: r.lastAccessedAt })));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

function deleteKeys(db: IDBDatabase, keys: string[]): Promise<void> {
  if (keys.length === 0) return Promise.resolve();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(OFFLINE_MEDIA_STORE, 'readwrite');
      const store = tx.objectStore(OFFLINE_MEDIA_STORE);
      for (const k of keys) store.delete(k);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function writeRecord(db: IDBDatabase, record: OfflineMediaRecord): Promise<{ ok: boolean; quotaError: boolean }> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(OFFLINE_MEDIA_STORE, 'readwrite');
      tx.objectStore(OFFLINE_MEDIA_STORE).put(record);
      tx.oncomplete = () => resolve({ ok: true, quotaError: false });
      tx.onerror = () => {
        const name = tx.error?.name ?? '';
        resolve({ ok: false, quotaError: name === 'QuotaExceededError' });
      };
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      resolve({ ok: false, quotaError: name === 'QuotaExceededError' });
    }
  });
}

export async function putOfflineBlob(
  input: { key: string; title: string; blob: Blob; mimeType?: string },
  maxBytes: number = OFFLINE_MEDIA_MAX_BYTES,
): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  try {
    const existingMeta = (await readAllMeta(db)).filter((m) => m.key !== input.key);
    const toEvict = selectLruEvictions(existingMeta, input.blob.size, maxBytes);
    await deleteKeys(db, toEvict);

    const now = Date.now();
    const record: OfflineMediaRecord = {
      key: input.key,
      title: input.title,
      mimeType: input.mimeType || input.blob.type || 'application/octet-stream',
      sizeBytes: input.blob.size,
      blob: input.blob,
      updatedAt: now,
      lastAccessedAt: now,
    };

    const res = await writeRecord(db, record);
    if (res.ok) return true;
    if (res.quotaError && existingMeta.length > 0) {
      const oldest = [...existingMeta].sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);
      const dropCount = Math.max(1, Math.ceil(oldest.length / 2));
      await deleteKeys(db, oldest.slice(0, dropCount).map((m) => m.key));
      const retry = await writeRecord(db, record);
      return retry.ok;
    }
    return false;
  } finally {
    db.close();
  }
}

export async function getOfflineBlob(key: string): Promise<OfflineMediaRecord | null> {
  const db = await openDb();
  if (!db) return null;
  try {
    const rec = await new Promise<OfflineMediaRecord | null>((resolve) => {
      try {
        const tx = db.transaction(OFFLINE_MEDIA_STORE, 'readonly');
        const req = tx.objectStore(OFFLINE_MEDIA_STORE).get(key);
        req.onsuccess = () => resolve((req.result as OfflineMediaRecord | undefined) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (rec) {
      await writeRecord(db, { ...rec, lastAccessedAt: Date.now() });
    }
    return rec;
  } finally {
    db.close();
  }
}

export async function deleteOfflineBlob(key: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    await deleteKeys(db, [key]);
  } finally {
    db.close();
  }
}

export async function clearOfflineBlobs(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(OFFLINE_MEDIA_STORE, 'readwrite');
        tx.objectStore(OFFLINE_MEDIA_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  } finally {
    db.close();
  }
}

export async function getOfflineCacheSummary(
  maxBytes: number = OFFLINE_MEDIA_MAX_BYTES,
): Promise<OfflineCacheSummary> {
  const db = await openDb();
  if (!db) return { totalBytes: 0, maxBytes, count: 0, keys: [] };
  try {
    const meta = await readAllMeta(db);
    return {
      totalBytes: meta.reduce((sum, m) => sum + Math.max(0, m.sizeBytes), 0),
      maxBytes,
      count: meta.length,
      keys: meta.map((m) => m.key),
    };
  } finally {
    db.close();
  }
}
