import { companyHighestCtc } from '../../shared/company-highest-ctc';
import { doc, getDocFromServer, onSnapshot } from 'firebase/firestore';
import { getFirebase } from '../lib/firebase';
import { readPersistentEntry, writePersistentEntry } from '../lib/persistent-cache';
import { chunkId, manifestSchema, parseDashboard, versionSchema } from '../../shared/publication';
import { combineAptiaResults, combineOracleResults, type DashboardResponse } from '../../shared/statistics';

type CachedDashboard = { version: string; checkedAt: number; data: DashboardResponse };
const dashboards = new Map<string, CachedDashboard>();
const pending = new Map<string, Promise<DashboardResponse>>();
const staleYears = new Set<number>();

function batchCacheKey(year: number): string {
  return `batch:v1:${year}`;
}

function manifestCheckTtl(year: number): number {
  return year === 2027 ? 30 * 60 * 1000 : 24 * 60 * 60 * 1000;
}

function isValidCachedDashboard(entry: unknown, year: number): entry is CachedDashboard {
  if (!entry || typeof entry !== 'object') return false;
  const candidate = entry as Partial<CachedDashboard>;
  return typeof candidate.version === 'string'
    && candidate.version.length > 0
    && typeof candidate.checkedAt === 'number'
    && candidate.data?.statistics?.batch?.year === year;
}

export function clearDashboardMemoryCacheForTests(): void {
  dashboards.clear();
  pending.clear();
  staleYears.clear();
}

export type DashboardStorageDeps = {
  requireVerifiedUid: () => Promise<string>;
  readManifest: (year: number) => Promise<unknown | null>;
  readVersion: (year: number, activeVersion: string) => Promise<unknown | null>;
  readChunk: (year: number, activeVersion: string, index: number) => Promise<string | null>;
  now?: () => number;
};

async function readFirebaseManifest(year: number): Promise<unknown | null> {
  const { db } = getFirebase();
  const snapshot = await getDocFromServer(doc(db, 'batches', String(year)));
  return snapshot.exists() ? snapshot.data() : null;
}

async function readFirebaseVersion(year: number, activeVersion: string): Promise<unknown | null> {
  const { db } = getFirebase();
  const snapshot = await getDocFromServer(doc(db, `batches/${year}/versions/${activeVersion}`));
  return snapshot.exists() ? snapshot.data() : null;
}

async function readFirebaseChunk(year: number, activeVersion: string, index: number): Promise<string | null> {
  const { db } = getFirebase();
  const snapshot = await getDocFromServer(doc(db, `batches/${year}/versions/${activeVersion}/views/${chunkId(index)}`));
  if (!snapshot.exists()) return null;
  const payload = snapshot.data().payload;
  return typeof payload === 'string' ? payload : null;
}

async function firebaseVerifiedUid(): Promise<string> {
  const { auth } = getFirebase();
  const token = await auth.currentUser?.getIdTokenResult();
  if (token?.signInProvider !== 'google.com' || token.claims.email_verified !== true || !auth.currentUser?.uid) {
    throw new Error('Sign in with Google to access placement data.');
  }
  return auth.currentUser.uid;
}

export function loadDashboard(year: number, { fresh = false }: { fresh?: boolean } = {}): Promise<DashboardResponse> {
  const key = `${getFirebase().auth.currentUser?.uid}:${year}:${fresh ? 'fresh' : 'cached'}`;
  const existing = pending.get(key);
  if (existing && !fresh) return existing;
  const request = fetchDashboard(year, fresh).finally(() => { if (pending.get(key) === request) pending.delete(key); });
  pending.set(key, request);
  return request;
}

export async function fetchDashboard(year: number, fresh = false, deps?: DashboardStorageDeps): Promise<DashboardResponse> {
  const activeDeps: DashboardStorageDeps = deps ?? {
    requireVerifiedUid: firebaseVerifiedUid,
    readManifest: readFirebaseManifest,
    readVersion: readFirebaseVersion,
    readChunk: readFirebaseChunk,
  };
  const now = activeDeps.now ?? Date.now;
  const uid = await activeDeps.requireVerifiedUid();
  const cacheKey = `${uid}:${year}`;

  let cached = dashboards.get(cacheKey);
  if (!cached) {
    const persisted = await readPersistentEntry<CachedDashboard>(batchCacheKey(year));
    if (isValidCachedDashboard(persisted, year)) {
      const statistics = combineOracleResults(persisted.data.statistics);
      cached = { ...persisted, data: { ...persisted.data, statistics } };
      dashboards.set(cacheKey, cached);
      while (dashboards.size > 6) dashboards.delete(dashboards.keys().next().value!);
    }
  }

  if (!fresh && cached && !staleYears.has(year) && now() - cached.checkedAt < manifestCheckTtl(year)) {
    return cached.data;
  }

  let rawManifest: unknown | null;
  try {
    rawManifest = await activeDeps.readManifest(year);
  } catch (cause) {
    if (!fresh && cached) return cached.data;
    throw cause;
  }
  if (!rawManifest) throw new Error('No published data for this batch. Run the Firestore seed command in 4amchanges.md.');
  const manifest = manifestSchema.parse(rawManifest);
  if (manifest.year !== year) throw new Error('Published batch does not match the requested graduation year.');
  staleYears.delete(year);

  if (cached?.version === manifest.activeVersion) {
    const refreshed: CachedDashboard = { version: cached.version, checkedAt: now(), data: cached.data };
    dashboards.set(cacheKey, refreshed);
    void writePersistentEntry(batchCacheKey(year), refreshed);
    return cached.data;
  }

  let rawVersion: unknown | null;
  let chunkPayloads: (string | null)[];
  try {
    rawVersion = await activeDeps.readVersion(year, manifest.activeVersion);
    if (!rawVersion) throw new Error('The published dataset version is incomplete. Run db:verify before publishing.');
    const version = versionSchema.parse(rawVersion);
    // Pin one version for the whole load; no function invocation or statistics recomputation.
    chunkPayloads = await Promise.all(Array.from({ length: version.chunkCount }, (_, i) => activeDeps.readChunk(year, manifest.activeVersion, i)));
    rawVersion = version;
  } catch (cause) {
    if (!fresh && cached) return cached.data;
    throw cause;
  }

  const version = rawVersion as ReturnType<typeof versionSchema.parse>;
  const json = chunkPayloads.map(payload => {
    if (typeof payload !== 'string') throw new Error('A published data chunk is missing or invalid.');
    return payload;
  }).join('');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json));
  const hash = [...new Uint8Array(digest)].map(v => v.toString(16).padStart(2, '0')).join('');
  if (hash !== version.payloadHash) throw new Error('Published data integrity check failed. Please ask the owner to run db:verify.');
  const dashboard = parseDashboard(JSON.parse(json));
  if (dashboard.statistics.batch.year !== year) throw new Error('Dashboard data belongs to a different batch.');
  dashboard.statistics = combineOracleResults(combineAptiaResults(dashboard.statistics));
  // Derive company display values only after verifying the immutable publication.
  for (const company of dashboard.statistics.companies) {
    company.highestCtc = companyHighestCtc(company);
  }
  const stored: CachedDashboard = { version: manifest.activeVersion, checkedAt: now(), data: dashboard };
  dashboards.set(cacheKey, stored);
  while (dashboards.size > 6) dashboards.delete(dashboards.keys().next().value!);
  void writePersistentEntry(batchCacheKey(year), stored);
  return dashboard;
}

/** Observe only the tiny publication pointer; download the dataset only when it changes. */
export function watchDashboardVersion(year: number, changed: () => void) {
  const { db, auth } = getFirebase();
  let version = dashboards.get(`${auth.currentUser?.uid}:${year}`)?.version;
  return onSnapshot(doc(db, 'batches', String(year)), { includeMetadataChanges: true }, snapshot => {
    if (snapshot.metadata.fromCache) return;
    const next = snapshot.data()?.activeVersion as string | undefined;
    const known = version ?? dashboards.get(`${auth.currentUser?.uid}:${year}`)?.version;
    if (known !== undefined && next !== known) {
      staleYears.add(year);
      changed();
    }
    version = next;
  }, () => { /* Initial load reports errors; the SDK reconnects transient failures. */ });
}
