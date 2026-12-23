import { useEffect, useMemo, useRef, useState } from 'react';
import { visibleYears } from '../app/routing';
import { community } from '../community/community-api';
import { loadDashboard } from '../dashboard/repository';
import { useAuth } from '../lib/auth';
import { readStoredJson, userCacheKey, writeStoredJson } from '../lib/persistent-cache';
import { defaultPostFilters, loadProcedurePosts, readCachedCompanies } from '../procedures/procedures-api';
import type { ProcedureCompany, ProcedurePost } from '../../shared/procedures';
import { normalizeSearch } from '../../shared/search';
import type { BatchSearchSource, ExperienceCompanySummary } from './global-search';

const EXP_COMPANIES_TTL = 10 * 60 * 1000;
const postQueryCache = new Map<string, ProcedurePost[]>();
const fallbackPostsCache = new Map<string, ProcedurePost[]>();

type StoredExpCompanies = { savedAt: number; rows: ExperienceCompanySummary[] };

function readStoredExpCompanies(uid: string | undefined): StoredExpCompanies | null {
  if (!uid) return null;
  const raw = readStoredJson<StoredExpCompanies>(userCacheKey(uid, 'global-search-exp-companies'));
  if (!raw || typeof raw.savedAt !== 'number' || !Array.isArray(raw.rows) || !raw.rows.length) return null;
  return raw;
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

export function useGlobalSearchData(activated: boolean, query: string) {
  const { user, allowed } = useAuth();
  const [batches, setBatches] = useState<BatchSearchSource[]>([]);
  const [batchesLoading, setBatchesLoading] = useState(false);
  const [experienceCompanies, setExperienceCompanies] = useState<ExperienceCompanySummary[]>([]);
  const [directoryCompanies, setDirectoryCompanies] = useState<ProcedureCompany[]>([]);
  const [remotePosts, setRemotePosts] = useState<ProcedurePost[]>([]);
  const [postsLoading, setPostsLoading] = useState(false);
  const [partialError, setPartialError] = useState(false);
  const loadedForUid = useRef<string | null>(null);
  const expLoadedForUid = useRef<string | null>(null);

  useEffect(() => {
    if (!allowed || !user?.uid) {
      loadedForUid.current = null;
      expLoadedForUid.current = null;
      setBatches([]);
      setExperienceCompanies([]);
      setDirectoryCompanies([]);
      setRemotePosts([]);
      setPartialError(false);
      return;
    }
    if (!activated) return;
    let active = true;

    if (loadedForUid.current !== user.uid) {
      loadedForUid.current = user.uid;
      const cachedDir = readCachedCompanies(user.uid)?.companies ?? [];
      if (cachedDir.length) setDirectoryCompanies(cachedDir);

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
      setRemotePosts([]);
      setPostsLoading(false);
      return;
    }
    const normalized = normalizeSearch(query);
    if (normalized.length < 2) {
      setRemotePosts([]);
      setPostsLoading(false);
      return;
    }
    const cacheKey = `${user.uid}:${normalized}`;
    const cached = postQueryCache.get(cacheKey);
    if (cached) {
      setRemotePosts(cached);
      setPostsLoading(false);
      return;
    }

    let active = true;
    setPostsLoading(true);
    const timer = window.setTimeout(() => {
      void community<{ rows: ProcedurePost[] }>('browse', { search: query.trim() }).then(result => {
        if (!active) return;
        const rows = Array.isArray(result?.rows) ? result.rows.filter(row => row?.published) : [];
        if (rows.length) {
          postQueryCache.delete(cacheKey);
          postQueryCache.set(cacheKey, rows);
          while (postQueryCache.size > 25) postQueryCache.delete(postQueryCache.keys().next().value!);
        }
        setRemotePosts(rows);
        setPostsLoading(false);
      }).catch(async () => {
        if (!active) return;
        // Fallback to direct Firestore read once per session if the browse API is unavailable.
        const existingFallback = fallbackPostsCache.get(user.uid);
        if (existingFallback) {
          setRemotePosts(existingFallback);
          setPostsLoading(false);
          return;
        }
        try {
          const direct = await loadProcedurePosts(defaultPostFilters);
          const rows = direct.rows.filter(row => row?.published);
          fallbackPostsCache.set(user.uid, rows);
          if (active) setRemotePosts(rows);
        } catch {
          if (active) setRemotePosts([]);
        } finally {
          if (active) setPostsLoading(false);
        }
      });
    }, 300);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [activated, allowed, query, user?.uid]);

  const localPosts = useMemo(() => {
    if (!activated || !allowed) return [];
    const fromPosts = readCachedLocalPosts(user?.uid);
    const fromPages = readCachedPagesBucket(user?.uid).posts;
    return [...fromPosts, ...fromPages];
  }, [activated, allowed, user?.uid, query]);

  const experiencePosts = useMemo(() => {
    const map = new Map<string, ProcedurePost>();
    for (const post of [...remotePosts, ...localPosts]) {
      if (post?.id && !map.has(post.id)) map.set(post.id, post);
    }
    return [...map.values()];
  }, [remotePosts, localPosts]);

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
