const DB_NAME = 'placd-cache-v1';
const STORE_NAME = 'entries';
const USER_CACHE_PREFIX = 'placd:u:v1:';
const SYNC_MARKER_PREFIX = 'placd:sync:v1:';

export type StoredLruEntry<T> = {
  key: string;
  savedAt: number;
  value: T;
};

let dbPromise: Promise<IDBDatabase | null> | null = null;

function storageAvailable(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function userCacheKey(uid: string, name: string): string {
  return `${USER_CACHE_PREFIX}${uid}:${name}`;
}

export function syncMarkerKey(uid: string): string {
  return `${SYNC_MARKER_PREFIX}${uid}`;
}

export function readStoredJson<T>(key: string): T | null {
  const storage = storageAvailable();
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeStoredJson(key: string, value: unknown): boolean {
  const storage = storageAvailable();
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeStoredKey(key: string): void {
  const storage = storageAvailable();
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    /* Ignore blocked browser storage. */
  }
}

export function clearUserStoredCaches(preserveUid?: string): void {
  const storage = storageAvailable();
  if (!storage) return;
  const keepUserPrefix = preserveUid ? `${USER_CACHE_PREFIX}${preserveUid}:` : '';
  const keepSyncKey = preserveUid ? syncMarkerKey(preserveUid) : '';
  try {
    const removals: string[] = [];
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (!key) continue;
      if (key.startsWith(USER_CACHE_PREFIX) && (!keepUserPrefix || !key.startsWith(keepUserPrefix))) {
        removals.push(key);
      } else if (key.startsWith(SYNC_MARKER_PREFIX) && key !== keepSyncKey) {
        removals.push(key);
      }
    }
    for (const key of removals) storage.removeItem(key);
  } catch {
    /* Ignore blocked browser storage. */
  }
}

function readLruBucket<T>(bucketKey: string): StoredLruEntry<T>[] {
  const raw = readStoredJson<unknown>(bucketKey);
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is StoredLruEntry<T> => (
    Boolean(item)
    && typeof item === 'object'
    && typeof (item as StoredLruEntry<T>).key === 'string'
    && typeof (item as StoredLruEntry<T>).savedAt === 'number'
    && 'value' in item
  ));
}

export function readLruValue<T>(bucketKey: string, entryKey: string): StoredLruEntry<T> | null {
  const items = readLruBucket<T>(bucketKey);
  return items.find(item => item.key === entryKey) ?? null;
}

export function writeLruValue<T>(bucketKey: string, entryKey: string, value: T, maxEntries: number, savedAt = Date.now()): boolean {
  const limit = Math.max(1, maxEntries);
  let next: StoredLruEntry<T>[] = [
    { key: entryKey, savedAt, value },
    ...readLruBucket<T>(bucketKey).filter(item => item.key !== entryKey),
  ].slice(0, limit);
  if (writeStoredJson(bucketKey, next)) return true;
  // Evict older entries if localStorage quota is tight on this device.
  while (next.length > 1) {
    next = next.slice(0, Math.max(1, Math.floor(next.length / 2)));
    if (writeStoredJson(bucketKey, next)) return true;
  }
  return false;
}

export function deleteLruMatching(bucketKey: string, predicate: (entryKey: string) => boolean): void {
  const items = readLruBucket<unknown>(bucketKey);
  if (!items.length) return;
  const filtered = items.filter(item => !predicate(item.key));
  if (filtered.length !== items.length) writeStoredJson(bucketKey, filtered);
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  dbPromise = new Promise(resolve => {
    let settled = false;
    const finish = (db: IDBDatabase | null) => {
      if (settled) return;
      settled = true;
      resolve(db);
    };
    const timer = setTimeout(() => finish(null), 2000);
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        try {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
        } catch {
          /* Ignore schema upgrade errors in restricted contexts. */
        }
      };
      request.onsuccess = () => {
        clearTimeout(timer);
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        finish(db);
      };
      request.onerror = () => {
        clearTimeout(timer);
        finish(null);
      };
      request.onblocked = () => {
        clearTimeout(timer);
        finish(null);
      };
    } catch {
      clearTimeout(timer);
      finish(null);
    }
  });
  return dbPromise;
}

export async function readPersistentEntry<T>(key: string): Promise<T | null> {
  const db = await openDatabase();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).get(key);
      request.onsuccess = () => resolve((request.result as T | undefined) ?? null);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writePersistentEntry<T>(key: string, value: T): Promise<boolean> {
  const db = await openDatabase();
  if (!db) return false;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function deletePersistentEntry(key: string): Promise<void> {
  const db = await openDatabase();
  if (!db) return;
  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

/** Test helper for resetting cached IndexedDB connection across mock environments. */
export function resetPersistentCacheForTests(): void {
  dbPromise = null;
}
