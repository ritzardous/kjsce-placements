import { useEffect, useState } from 'react';
import { community, onInvalidatePages } from '../community/community-api';
import { companyBrowseKey } from '../../shared/company-identity';
import { useAuth } from '../lib/auth';

type CompanyExperienceSummary = { count: number; companyLogo?: string };
type CompanySummaries = Map<string, CompanyExperienceSummary>;
const emptySummaries: CompanySummaries = new Map();
let cached: { uid: string; summaries: CompanySummaries; fetchedAt: number } | undefined;
let pending: { uid: string; request: Promise<CompanySummaries> } | undefined;

export function invalidateCompanyExperienceCounts() {
  cached = undefined;
  pending = undefined;
}

onInvalidatePages(action => {
  if (action === 'browse' || action === 'companyBrowse') invalidateCompanyExperienceCounts();
});

function fetchCompanyExperienceSummaries(uid: string): Promise<CompanySummaries> {
  if (cached?.uid === uid && Date.now() - cached.fetchedAt < 120000) {
    return Promise.resolve(cached.summaries);
  }
  if (pending?.uid === uid) return pending.request;
  const request = community<{ rows: ({ companyKey: string } & CompanyExperienceSummary)[] }>('companyBrowse', {})
    .then(result => {
      const summaries: CompanySummaries = new Map();
      for (const { companyKey, count, companyLogo } of result.rows) {
        if (companyKey && count > 0) summaries.set(companyBrowseKey(companyKey), { count, companyLogo });
      }
      if (pending?.request === request) cached = { uid, summaries, fetchedAt: Date.now() };
      return summaries;
    })
    .catch(() => cached?.uid === uid ? cached.summaries : emptySummaries)
    .finally(() => {
      if (pending?.request === request) pending = undefined;
    });
  pending = { uid, request };
  return request;
}

export function useCompanyExperienceSummaries(enabled: boolean) {
  const { user } = useAuth();
  const uid = user?.uid;
  const [loaded, setLoaded] = useState(cached);
  const summaries = loaded?.uid === uid ? loaded?.summaries : undefined;
  useEffect(() => {
    if (!enabled || !uid) return;
    let active = true;
    void fetchCompanyExperienceSummaries(uid).then(result => {
      if (active) setLoaded({ uid, summaries: result, fetchedAt: Date.now() });
    });
    return () => { active = false; };
  }, [enabled, uid]);
  return { summaries: enabled ? summaries ?? emptySummaries : emptySummaries, loading: Boolean(enabled && uid && !summaries) };
}

export function useCompanyExperienceCount(companyKey: string | undefined) {
  const { summaries, loading } = useCompanyExperienceSummaries(Boolean(companyKey));
  const count = companyKey ? summaries.get(companyBrowseKey(companyKey))?.count ?? 0 : 0;
  return { count, hasExperiences: count > 0, loading };
}
