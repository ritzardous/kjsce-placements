import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearUserStoredCaches,
  deleteLruMatching,
  readLruValue,
  readPersistentEntry,
  readStoredJson,
  resetPersistentCacheForTests,
  syncMarkerKey,
  userCacheKey,
  writeLruValue,
  writePersistentEntry,
  writeStoredJson,
} from '../../src/lib/persistent-cache';
import { clearDashboardMemoryCacheForTests, fetchDashboard } from '../../src/dashboard/repository';

function createMemoryStorage(maxBytes = Number.POSITIVE_INFINITY): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear() { map.clear(); },
    getItem(key: string) { return map.get(key) ?? null; },
    key(index: number) { return [...map.keys()][index] ?? null; },
    removeItem(key: string) { map.delete(key); },
    setItem(key: string, value: string) {
      if (value.length > maxBytes) throw new DOMException('QuotaExceededError', 'QuotaExceededError');
      map.set(key, value);
    },
  };
}

function createMemoryIndexedDb() {
  const store = new Map<string, unknown>();
  const fakeDb = {
    objectStoreNames: { contains: () => true },
    createObjectStore: () => ({}),
    close: () => {},
    onversionchange: null as null | (() => void),
    transaction(_name: string, _mode: string) {
      const tx = {
        oncomplete: null as null | (() => void),
        onerror: null as null | (() => void),
        onabort: null as null | (() => void),
        objectStore() {
          return {
            get(key: string) {
              const req = { result: store.get(key), onsuccess: null as null | (() => void), onerror: null as null | (() => void) };
              queueMicrotask(() => req.onsuccess?.());
              return req;
            },
            put(value: unknown, key: string) {
              store.set(key, value);
              queueMicrotask(() => tx.oncomplete?.());
            },
            delete(key: string) {
              store.delete(key);
              queueMicrotask(() => tx.oncomplete?.());
            },
          };
        },
      };
      return tx;
    },
  };
  return {
    store,
    factory: {
      open() {
        const req = {
          result: fakeDb,
          onupgradeneeded: null as null | (() => void),
          onsuccess: null as null | (() => void),
          onerror: null as null | (() => void),
          onblocked: null as null | (() => void),
        };
        queueMicrotask(() => req.onsuccess?.());
        return req;
      },
    } as unknown as IDBFactory,
  };
}

async function sampleDashboardJson() {
  const data = {
    metadata: { source_updated_at: '2026-12-23T00:00:00Z', extraction_notes: [] },
    statistics: {
      batch: { year: 2027, registeredStudents: null, registrationSource: 'Registered student count from TPO.', degreeScope: 'UG' },
      summary: {
        announcements: 1, selections: 1, reportedHires: 1, uniqueStudents: 1, multiSelectedStudents: 0, companies: 1,
        highestCtc: 12, avgCtc: 12, medianCtc: 12, ctcCoverage: 1, reportedCounter: null, placementRate: null, notConfirmedPlaced: null,
        firstDate: '2026-10-01', latestDate: '2026-10-01', multiBranchCompanies: 0, techCompanies: 1,
      },
      candidates: [],
      roles: [],
      types: [],
      branchRanking: [],
      months: [],
      histogram: [],
      companies: [{ key: 'acme', name: 'Acme', type: 'Tech', announcements: [], totalHired: 1, highestCtc: 12, roles: ['SDE'], branches: ['COMPS'], firstDate: '2026-10-01', lastDate: '2026-10-01' }],
      branches: [],
      timeline: [],
    },
  };
  const json = JSON.stringify(data);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json));
  const payloadHash = [...new Uint8Array(digest)].map(v => v.toString(16).padStart(2, '0')).join('');
  return { json, payloadHash };
}

test('persistent storage handles bounded LRU eviction and user-scoped cleanup', () => {
  const previousStorage = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: createMemoryStorage(240) });
  try {
    const bucket = userCacheKey('user-a', 'pages');
    assert.equal(writeLruValue(bucket, 'k1', { rows: 'x'.repeat(20) }, 2, 100), true);
    assert.equal(writeLruValue(bucket, 'k2', { rows: 'y'.repeat(20) }, 2, 200), true);
    assert.equal(writeLruValue(bucket, 'k3', { rows: 'z'.repeat(20) }, 2, 300), true);
    assert.equal(readLruValue(bucket, 'k1'), null);
    assert.ok(readLruValue(bucket, 'k3'));

    // Quota overflow triggers trimming older entries so newer entry still persists.
    assert.equal(writeLruValue(bucket, 'k4', { rows: 'w'.repeat(40) }, 4, 400), true);
    assert.ok(readLruValue(bucket, 'k4'));

    deleteLruMatching(bucket, key => key === 'k4');
    assert.equal(readLruValue(bucket, 'k4'), null);

    writeStoredJson(syncMarkerKey('user-a'), 't1');
    writeStoredJson(syncMarkerKey('user-b'), 't2');
    writeStoredJson(userCacheKey('user-b', 'companies'), [{ key: 'acme' }]);
    clearUserStoredCaches('user-a');
    assert.equal(readStoredJson<string>(syncMarkerKey('user-a')), 't1');
    assert.equal(readStoredJson<string>(syncMarkerKey('user-b')), null);
    assert.equal(readStoredJson(userCacheKey('user-b', 'companies')), null);
    clearUserStoredCaches();
    assert.equal(readStoredJson<string>(syncMarkerKey('user-a')), null);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: previousStorage });
  }
});

test('batch repository reuses IndexedDB across reloads, validates versions in 1 read, and falls back on quota errors', async () => {
  const previousIdb = globalThis.indexedDB;
  const mockIdb = createMemoryIndexedDb();
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: mockIdb.factory });
  resetPersistentCacheForTests();
  clearDashboardMemoryCacheForTests();

  try {
    const { json, payloadHash } = await sampleDashboardJson();
    let clock = 1_000_000;
    let reads = { manifest: 0, version: 0, chunk: 0 };
    let failReads = false;
    let activeVersion = 'a'.repeat(64);

    const deps = {
      requireVerifiedUid: async () => 'student-1',
      now: () => clock,
      readManifest: async (year: number) => {
        reads.manifest++;
        if (failReads) {
          const err = new Error('Quota exceeded') as Error & { code: string };
          err.code = 'resource-exhausted';
          throw err;
        }
        return { year, activeVersion };
      },
      readVersion: async () => {
        reads.version++;
        return { schemaVersion: 1, chunkCount: 1, payloadHash };
      },
      readChunk: async () => {
        reads.chunk++;
        return json;
      },
    };

    // Uncached failure still throws cleanly.
    failReads = true;
    await assert.rejects(() => fetchDashboard(2027, false, deps), /Quota exceeded/);
    failReads = false;
    reads = { manifest: 0, version: 0, chunk: 0 };

    // First load downloads manifest + version + chunks.
    const first = await fetchDashboard(2027, false, deps);
    assert.equal(first.statistics.batch.year, 2027);
    assert.deepEqual(reads, { manifest: 1, version: 1, chunk: 1 });
    await writePersistentEntry('batch:v1:2027', { version: activeVersion, checkedAt: clock, data: first });

    // Simulated reload within 10m TTL uses IndexedDB with 0 reads.
    clearDashboardMemoryCacheForTests();
    clock += 60_000;
    const second = await fetchDashboard(2027, false, deps);
    assert.equal(second.statistics.companies[0].key, 'acme');
    assert.deepEqual(reads, { manifest: 1, version: 1, chunk: 1 });

    // After TTL expires and version is unchanged, only 1 manifest read occurs (0 version/chunk reads).
    clearDashboardMemoryCacheForTests();
    clock += 31 * 60_000;
    const third = await fetchDashboard(2027, false, deps);
    assert.equal(third.statistics.batch.year, 2027);
    assert.deepEqual(reads, { manifest: 2, version: 1, chunk: 1 });

    // Quota exhaustion after TTL still serves cached IndexedDB copy cleanly.
    clearDashboardMemoryCacheForTests();
    clock += 31 * 60_000;
    failReads = true;
    const offlineFallback = await fetchDashboard(2027, false, deps);
    assert.equal(offlineFallback.statistics.batch.year, 2027);

    // Explicit fresh reload never hides errors behind stale data.
    await assert.rejects(() => fetchDashboard(2027, true, deps), /Quota exceeded/);

    // Integrity check failures must remain fatal even if cached data exists.
    failReads = false;
    activeVersion = 'b'.repeat(64);
    clearDashboardMemoryCacheForTests();
    await assert.rejects(
      () => fetchDashboard(2027, false, {
        ...deps,
        readVersion: async () => ({ schemaVersion: 1, chunkCount: 1, payloadHash: '0'.repeat(64) }),
      }),
      /integrity check failed/i,
    );

    // Also verify IndexedDB write/read helper roundtrip cleanly.
    assert.equal(await writePersistentEntry('probe', { ok: true }), true);
    assert.deepEqual(await readPersistentEntry('probe'), { ok: true });
  } finally {
    clearDashboardMemoryCacheForTests();
    resetPersistentCacheForTests();
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: previousIdb });
  }
});
