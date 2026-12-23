import { useEffect, useMemo, useRef, useState } from 'react';
import { visibleYears } from '../app/routing';
import { community, onInvalidatePages } from '../community/community-api';
import { loadDashboard } from '../dashboard/repository';
import { useAuth } from '../lib/auth';
import { readStoredJson, removeStoredKey, userCacheKey, writeStoredJson } from '../lib/persistent-cache';
import { readCachedCompanies } from '../procedures/procedures-api';
import type { ProcedureCompany, ProcedurePost } from '../../shared/procedures';
import { normalizeSearch } from '../../shared/search';
import { shouldSkipRemotePostSearch, type BatchSearchSource, type ExperienceCompanySummary } from './global-search';

const EXP_COMPANIES_TTL = 6 * 60 * 60 * 1000; // 6 hours (invalidated on publish/edit)
const POST_QUERY_TTL = 6 * 60 * 60 * 1000;    // 6 hours (including empty misses)
const MAX_CACHED_QUERIES = 60;
const MAX_CATALOG_POSTS = 100;
const BROWSE_DEBOUNCE_MS = 650;

type StoredExpCompanies = { savedAt: number; rows: ExperienceCompanySummary[] };
type StoredQueryMap = Record<string, { savedAt: number; postIds: string[] }>;
type StoredPostCatalog = { savedAt: number; posts: ProcedurePost[] };

function readStoredExpCompanies(uid: string | undefined): StoredExpCompanies | null {
  if (!uid) return null;
  const raw = readStoredJson<StoredExpCompanies>(userCacheKey(uid, 'global-search-exp-companies'));
  if (!raw || typeof raw.savedAt !== 'number' || !Array.isArray(raw.rows) || !raw.rows.length) return null;
  return raw;
}

function readStoredQueryMap(uid: string): StoredQueryMap {
  const raw = readStoredJson<StoredQueryMap>(userCacheKey(uid, 'global-search-queries'));
  if (!raw || typeof raw !== 'object') return {};
  return raw;
}

function writeStoredQueryEntry(uid: string, normalized: string, postIds: string[]): void {
  const now = Date.now();
  const map = readStoredQueryMap(uid);
  map[normalized] = { savedAt: now, postIds };
  const entries = Object.entries(map)
    .filter(([, entry]) => entry && typeof entry.savedAt === 'number' && now - entry.savedAt < POST_QUERY_TTL)
    .sort((a, b) => b[1].savedAt - a[1].savedAt)
    .slice(0, MAX_CACHED_QUERIES);
  writeStoredJson(userCacheKey(uid, 'global-search-queries'), Object.fromEntries(entries));
}

function readStoredCatalog(uid: string | undefined): ProcedurePost[] {
  if (!uid) return [];
  const raw = readStoredJson<StoredPostCatalog>(userCacheKey(uid, 'global-search-post-catalog'));
  if (!raw || !Array.isArray(raw.posts)) return [];
  return raw.posts.filter((post): post is ProcedurePost => Boolean(post?.id && post.published));
}

function mergeIntoCatalog(uid: string, incoming: ProcedurePost[]): ProcedurePost[] {
  if (!incoming.length) return readStoredCatalog(uid);
  const map = new Map<string, ProcedurePost>();
  for (const post of [...incoming, ...readStoredCatalog(uid)]) {
    if (post?.id && post.published && !map.has(post.id)) map.set(post.id, post);
  }
  const merged = [...map.values()].slice(0, MAX_CATALOG_POSTS);
  writeStoredJson(userCacheKey(uid, 'global-search-post-catalog'), { savedAt: Date.now(), posts: merged });
  return merged;
}

function readCachedPagesBucket(uid: string | undefined): { companies: ExperienceCompanySummary[]; posts: ProcedurePost[] } {
  if (!uid) return { companies: [], posts: [] };
  const raw = readStoredJson<Array<{ key?: string; value?: { rows?: unknown[] } }>>(userCacheKey(uid, 'pages'));
  if (!Array.isArray(raw)) return { companies: [], posts: [] };
  const companies = new Map<string, ExperienceCompanySummary>();
  const posts = new Map<string, ProcedurePost>();
  for (const entry of raw) {
    const key = entry?.key || '';
    const rows = Array.isArray(entry?.value?.rows) ? entry.value.rows : [];
    if (key.includes(':companyBrowse:')) {
      for (const row of rows as ExperienceCompanySummary[]) {
        if (row?.companyKey && !companies.has(row.companyKey)) companies.set(row.companyKey, row);
      }
    } else if (key.includes(':browse:')) {
      for (const row of rows as ProcedurePost[]) {
        if (row?.id && row.published && !posts.has(row.id)) posts.set(row.id, row);
      }
    }
  }
  return { companies: [...companies.values()], posts: [...posts.values()] };
}

function readCachedLocalPosts(uid: string | undefined): ProcedurePost[] {
  if (!uid) return [];
  const raw = readStoredJson<Array<{ value?: ProcedurePost }>>(userCacheKey(uid, 'posts'));
  if (!Array.isArray(raw)) return [];
  return raw.map(entry => entry?.value).filter((post): post is ProcedurePost => Boolean(post?.id && post.published));
}

function invalidateUserSearchCaches(uid: string): void {
  removeStoredKey(userCacheKey(uid, 'global-search-exp-companies'));
  removeStoredKey(userCacheKey(uid, 'global-search-queries'));
  removeStoredKey(userCacheKey(uid, 'global-search-post-catalog'));
}

export function useGlobalSearchData(activated: boolean, query: string) {
  const { user, allowed } = useAuth();
  const [batches, setBatches] = useState<BatchSearchSource[]>([]);
  const [batchesLoading, setBatchesLoading] = useState(false);
  const [experienceCompanies, setExperienceCompanies] = useState<ExperienceCompanySummary[]>([]);
  const [directoryCompanies, setDirectoryCompanies] = useState<ProcedureCompany[]>([]);
  const [catalogPosts, setCatalogPosts] = useState<ProcedurePost[]>([]);
  const [postsLoading, setPostsLoading] = useState(false);
  const [partialError, setPartialError] = useState(false);
  const loadedForUid = useRef<string | null>(null);
  const expLoadedForUid = useRef<string | null>(null);

  // Clear local search caches immediately when a post/company is published or modified.
  useEffect(() => {
    if (!user?.uid) return;
    const uid = user.uid;
    const stop = onInvalidatePages(action => {
      if (action === 'browse' || action === 'companyBrowse') {
        invalidateUserSearchCaches(uid);
        expLoadedForUid.current = null;
      }
    });
    return () => { stop(); };
  }, [user?.uid]);

  useEffect(() => {
    if (!allowed || !user?.uid) {
      loadedForUid.current = null;
      expLoadedForUid.current = null;
      setBatches([]);
      setExperienceCompanies([]);
      setDirectoryCompanies([]);
      setCatalogPosts([]);
      setPartialError(false);
      return;
    }
    if (!activated) return;
    let active = true;

    if (loadedForUid.current !== user.uid) {
      loadedForUid.current = user.uid;
      const cachedDir = readCachedCompanies(user.uid)?.companies ?? [];
      if (cachedDir.length) setDirectoryCompanies(cachedDir);

      const storedCatalog = readStoredCatalog(user.uid);
      if (storedCatalog.length) setCatalogPosts(storedCatalog);

      setBatchesLoading(true);
      setPartialError(false);

      void Promise.allSettled(visibleYears.map(async year => {
        const response = await loadDashboard(year);
        return { year, statistics: response.statistics };
      })).then(results => {
        if (!active) return;
        const loaded = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
        setBatches(loaded);
        if (results.some(result => result.status === 'rejected')) setPartialError(true);
        setBatchesLoading(false);
      });
    }

    if (expLoadedForUid.current !== user.uid) {
      const storedExp = readStoredExpCompanies(user.uid);
      const fromPages = readCachedPagesBucket(user.uid).companies;
      const seeded = storedExp?.rows.length ? storedExp.rows : fromPages;
      if (seeded.length) setExperienceCompanies(seeded);

      const expFresh = Boolean(storedExp && storedExp.rows.length > 0 && Date.now() - storedExp.savedAt < EXP_COMPANIES_TTL);
      if (expFresh) {
        expLoadedForUid.current = user.uid;
      } else {
        void community<{ rows: ExperienceCompanySummary[] }>('companyBrowse', {}).then(result => {
          if (!active || !Array.isArray(result?.rows) || !result.rows.length) return;
          expLoadedForUid.current = user.uid;
          setExperienceCompanies(result.rows);
          writeStoredJson(userCacheKey(user.uid, 'global-search-exp-companies'), { savedAt: Date.now(), rows: result.rows });
        }).catch(() => {
          /* Retry cleanly on next search open; keep any cached experience companies. */
        });
      }
    }

    return () => { active = false; };
  }, [activated, allowed, user?.uid]);

  useEffect(() => {
    if (!activated || !allowed || !user?.uid) {
      setPostsLoading(false);
      return;
    }
    const normalized = normalizeSearch(query);
    if (shouldSkipRemotePostSearch(query, batches, experienceCompanies)) {
      setPostsLoading(false);
      return;
    }

    const uid = user.uid;
    const queryMap = readStoredQueryMap(uid);
    const cachedQuery = queryMap[normalized];
    if (cachedQuery && Date.now() - cachedQuery.savedAt < POST_QUERY_TTL) {
      setPostsLoading(false);
      return;
    }

    let active = true;
    setPostsLoading(true);
    const timer = window.setTimeout(() => {
      void community<{ rows: ProcedurePost[] }>('browse', { search: query.trim() }).then(result => {
        if (!active) return;
        const rows = Array.isArray(result?.rows) ? result.rows.filter(row => row?.published) : [];
        // Persist BOTH matches AND empty results for 6 hours so repeat searches cost 0 reads.
        writeStoredQueryEntry(uid, normalized, rows.map(row => row.id));
        if (rows.length) setCatalogPosts(mergeIntoCatalog(uid, rows));
        setPostsLoading(false);
      }).catch(() => {
        // Never fall back to uncached Firestore scans when API/quota fails; rely on cached catalog.
        if (active) setPostsLoading(false);
      });
    }, BROWSE_DEBOUNCE_MS);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [activated, allowed, query, user?.uid, batches, experienceCompanies]);

  const localPosts = useMemo(() => {
    if (!activated || !allowed) return [];
    const fromPosts = readCachedLocalPosts(user?.uid);
    const fromPages = readCachedPagesBucket(user?.uid).posts;
    return [...fromPosts, ...fromPages];
  }, [activated, allowed, user?.uid]);

  const experiencePosts = useMemo(() => {
    const map = new Map<string, ProcedurePost>();
    for (const post of [...catalogPosts, ...localPosts]) {
      if (post?.id && !map.has(post.id)) map.set(post.id, post);
    }
    return [...map.values()];
  }, [catalogPosts, localPosts]);

  return {
    batches,
    batchesLoading,
    experienceCompanies,
    experiencePosts,
    directoryCompanies,
    postsLoading,
    partialError,
  };
}
