import { canonicalCompanyKey, canonicalCompanyName, companyBrowseKey, companyBrowseName } from '../../shared/company-identity';
import { companyMatchScore, matchesSearch, normalizeSearch } from '../../shared/search';
import type { Statistics } from '../../shared/statistics';
import { postTitle, type ProcedureCompany, type ProcedurePost } from '../../shared/procedures';

export type ExperienceCompanySummary = {
  id: string;
  companyKey: string;
  companyName: string;
  companyLogo?: string;
  count: number;
  publishedAt?: number;
  score?: number;
};

export type BatchSearchSource = {
  year: number;
  statistics: Statistics;
};

export type SearchCompanyResult = {
  kind: 'company';
  key: string;
  name: string;
  companyLogo?: string;
  year: number | null;
  years: number[];
  totalHired: number;
  highestCtc: number | null;
  experienceCount: number;
  experienceOnly: boolean;
  showExperienceLink: boolean;
  href: string;
  experienceHref?: string;
  score: number;
};

export type SearchCandidateResult = {
  kind: 'candidate';
  year: number;
  name: string;
  roll: string;
  role: string;
  branch: string;
  company: string;
  companyKey: string;
  ctc: number | null;
  href: string;
  score: number;
};

export type SearchRoleResult = {
  kind: 'role';
  role: string;
  years: number[];
  count: number;
  companies: string[];
  companyItems: Array<{ key: string; name: string; companyLogo?: string }>;
  primaryYear: number;
  href: string;
  score: number;
};

export type SearchExperienceResult = {
  kind: 'experience';
  id: string;
  companyKey: string;
  companyName: string;
  companyLogo?: string;
  title: string;
  role: string;
  year: number | null;
  href: string;
  score: number;
};

export type SearchSectionKey = 'companies' | 'experiences' | 'candidates' | 'roles';

export type GlobalSearchResults = {
  companies: SearchCompanyResult[];
  candidates: SearchCandidateResult[];
  roles: SearchRoleResult[];
  experiences: SearchExperienceResult[];
  sectionOrder: SearchSectionKey[];
  total: number;
};

export const CANDIDATE_SEARCH_EVENT = 'placd-candidate-search';
export const CANDIDATE_FOCUS_EVENT = 'placd-candidate-focus';
export const CANDIDATE_FOCUS_STORAGE_KEY = 'focus-candidate';

export function batchRouteHref(page: string, year: number): string {
  return `${year === 2026 ? '#' : `#${year}/`}${page}`;
}

export function triggerCandidateSearchNavigation(year: number, search: string, role: string | null = null): void {
  const cleanedSearch = search.trim();
  const cleanedRole = role ? role.trim() : '';
  try {
    sessionStorage.setItem('candidate-search-text', cleanedSearch);
    sessionStorage.setItem('candidate-search-role', cleanedRole);
    sessionStorage.setItem('candidate-search-year', String(year));
  } catch { /* Navigation still succeeds. */ }
  window.dispatchEvent(new CustomEvent(CANDIDATE_SEARCH_EVENT, { detail: { year, search: cleanedSearch, role: cleanedRole || null } }));
  const target = batchRouteHref('candidates', year);
  if (location.hash.split('?')[0] !== target) location.hash = target;
}

export function triggerCandidateFocusNavigation(year: number, companyKey: string, roll: string, name: string): void {
  const canonical = companyBrowseKey(companyKey);
  const payload = { year, companyKey: canonical, roll: roll.trim(), name: name.trim() };
  try {
    sessionStorage.setItem(CANDIDATE_FOCUS_STORAGE_KEY, JSON.stringify(payload));
  } catch { /* Navigation still succeeds. */ }
  window.dispatchEvent(new CustomEvent(CANDIDATE_FOCUS_EVENT, { detail: payload }));
  const target = batchRouteHref(`company/${encodeURIComponent(canonical)}`, year);
  if (location.hash.split('?')[0] !== target) location.hash = target;
}

type CompanyYearRow = {
  year: number;
  name: string;
  totalHired: number;
  highestCtc: number | null;
  roles: Set<string>;
};

type CompanyAccumulator = {
  key: string;
  name: string;
  companyLogo?: string;
  type: string;
  roles: Set<string>;
  yearRows: Map<number, CompanyYearRow>;
  experienceCount: number;
  hasPlacement: boolean;
};

function candidateMatchScore(
  candidate: { name: string; roll: string; role: string; company: string; branch: string },
  query: string,
  normalizedQuery: string,
): number {
  const combined = `${candidate.name} ${candidate.roll} ${candidate.role} ${candidate.company} ${candidate.branch}`;
  if (!matchesSearch(combined, query)) return 0;
  const roll = normalizeSearch(candidate.roll);
  const name = normalizeSearch(candidate.name);
  const role = normalizeSearch(candidate.role);
  const compactQuery = normalizedQuery.replace(/\s+/g, '');
  const compactRoll = roll.replace(/\s+/g, '');
  if (compactQuery && compactRoll === compactQuery) return 1200;
  if (compactQuery.length >= 4 && compactRoll.includes(compactQuery)) return 980;
  if (name === normalizedQuery) return 1100;
  if (name.startsWith(normalizedQuery)) return 900;
  if (name.includes(normalizedQuery)) return 760;
  if (role === normalizedQuery) return 680;
  if (role.includes(normalizedQuery)) return 560;
  return 400;
}

function roleMatchScore(role: string, normalizedQuery: string): number {
  const normalizedRole = normalizeSearch(role);
  if (!normalizedRole || !matchesSearch(role, normalizedQuery)) return 0;
  if (normalizedRole === normalizedQuery) return 1000;
  if (normalizedRole.startsWith(normalizedQuery)) return 820;
  const words = normalizedRole.split(' ');
  if (words.some(word => word === normalizedQuery)) return 760;
  if (words.some(word => word.startsWith(normalizedQuery))) return 640;
  return 450;
}

function experienceMatchScore(post: ProcedurePost, normalizedQuery: string): number {
  const title = postTitle(post);
  const companyName = canonicalCompanyName(post.companyKey, post.companyName);
  const haystack = `${companyName} ${post.companyKey} ${title} ${post.role || ''} ${post.summary || ''}`;
  if (!matchesSearch(haystack, normalizedQuery)) return 0;
  const nCompany = normalizeSearch(companyName);
  const nTitle = normalizeSearch(title);
  const nRole = normalizeSearch(post.role || '');
  if (nCompany === normalizedQuery) return 960;
  if (nCompany.startsWith(normalizedQuery)) return 820;
  if (nTitle.includes(normalizedQuery)) return 740;
  if (nRole.includes(normalizedQuery)) return 680;
  return 500;
}

export function shouldSkipRemotePostSearch(
  rawQuery: string,
  batches: BatchSearchSource[],
  experienceCompanies: ExperienceCompanySummary[] = [],
): boolean {
  const normalized = normalizeSearch(rawQuery);
  if (normalized.length < 3) return true;
  // Never hit Firestore experience search for roll numbers.
  if (/\d{5,}/.test(normalized.replace(/\s+/g, ''))) return true;
  // If the query already matches an experience company, we DO want its blog posts.
  const matchesExpCompany = experienceCompanies.some(exp =>
    companyMatchScore({ name: exp.companyName, key: exp.companyKey }, rawQuery) > 0,
  );
  if (matchesExpCompany) return false;
  // Skip remote blog scans when the query matches a student name but no company or role.
  let matchesStudentName = false;
  let matchesCompanyOrRole = false;
  for (const { statistics } of batches) {
    for (const company of statistics.companies) {
      if (companyMatchScore({ name: company.name, key: company.key, type: company.type, roles: company.roles }, rawQuery) > 0) {
        matchesCompanyOrRole = true;
        break;
      }
    }
    if (matchesCompanyOrRole) break;
    if (!matchesStudentName) {
      matchesStudentName = statistics.candidates.some(candidate =>
        normalizeSearch(candidate.name).includes(normalized),
      );
    }
  }
  return matchesStudentName && !matchesCompanyOrRole;
}

export function searchGlobalIndex(
  rawQuery: string,
  batches: BatchSearchSource[],
  experienceCompanies: ExperienceCompanySummary[] = [],
  experiencePosts: ProcedurePost[] = [],
  directoryCompanies: ProcedureCompany[] = [],
): GlobalSearchResults {
  const query = rawQuery.trim();
  const normalizedQuery = normalizeSearch(query);
  if (!normalizedQuery) {
    return { companies: [], candidates: [], roles: [], experiences: [], sectionOrder: ['companies', 'experiences', 'candidates', 'roles'], total: 0 };
  }

  const orderedBatches = [...batches].sort((a, b) => b.year - a.year);
  const companyMap = new Map<string, CompanyAccumulator>();

  const ensureCompany = (rawKey: string, rawName: string) => {
    const key = companyBrowseKey(rawKey || rawName);
    let existing = companyMap.get(key);
    if (!existing) {
      existing = {
        key,
        name: companyBrowseName(key, rawName),
        type: '',
        roles: new Set(),
        yearRows: new Map(),
        experienceCount: 0,
        hasPlacement: false,
      };
      companyMap.set(key, existing);
    }
    return existing;
  };

  for (const { year, statistics } of orderedBatches) {
    for (const company of statistics.companies) {
      const acc = ensureCompany(company.key, company.name);
      acc.hasPlacement = true;
      const existingYear = acc.yearRows.get(year) ?? {
        year,
        name: companyBrowseName(acc.key, company.name),
        totalHired: 0,
        highestCtc: null,
        roles: new Set<string>(),
      };
      existingYear.totalHired += Number(company.totalHired) || 0;
      if (typeof company.highestCtc === 'number' && (existingYear.highestCtc === null || company.highestCtc > existingYear.highestCtc)) {
        existingYear.highestCtc = company.highestCtc;
      }
      for (const role of company.roles || []) {
        if (role) {
          existingYear.roles.add(role);
          acc.roles.add(role);
        }
      }
      acc.yearRows.set(year, existingYear);
      if (!acc.type && company.type) acc.type = company.type;
      if (year >= Math.max(...acc.yearRows.keys())) {
        acc.name = companyBrowseName(acc.key, company.name);
      }
    }
  }

  for (const exp of experienceCompanies) {
    if (!exp.companyKey && !exp.companyName) continue;
    const acc = ensureCompany(exp.companyKey, exp.companyName);
    acc.experienceCount = Math.max(acc.experienceCount, Number(exp.count) || 0);
    if (exp.companyLogo && !acc.companyLogo) acc.companyLogo = exp.companyLogo;
    if (!acc.hasPlacement && exp.companyName) acc.name = companyBrowseName(acc.key, exp.companyName);
  }

  for (const dir of directoryCompanies) {
    if (!dir.key && !dir.name) continue;
    const key = companyBrowseKey(dir.key || dir.name);
    if (!companyMap.has(key)) ensureCompany(key, dir.name);
  }

  // Merge companies referenced directly by experience posts even if companyBrowse cache missed them.
  for (const post of experiencePosts) {
    if (!post.published) continue;
    const key = companyBrowseKey(post.companyKey || post.companyName);
    const acc = ensureCompany(key, post.companyName);
    if (acc.experienceCount === 0) acc.experienceCount = 1;
    if (post.companyLogo && !acc.companyLogo) acc.companyLogo = post.companyLogo;
  }

  const companies: SearchCompanyResult[] = [];
  for (const acc of companyMap.values()) {
    const score = companyMatchScore({ name: acc.name, key: acc.key, type: acc.type, roles: [...acc.roles] }, query);
    if (score <= 0) continue;
    const experienceOnly = !acc.hasPlacement;
    // Skip directory-only entries that have neither placement records nor published experiences.
    if (experienceOnly && acc.experienceCount === 0) continue;
    const experienceHref = acc.experienceCount > 0 ? `#procedures/company?company=${encodeURIComponent(acc.key)}` : undefined;
    const boost = acc.experienceCount > 0 ? 10 : 0;

    if (experienceOnly) {
      companies.push({
        kind: 'company',
        key: acc.key,
        name: acc.name,
        companyLogo: acc.companyLogo,
        year: null,
        years: [],
        totalHired: 0,
        highestCtc: null,
        experienceCount: acc.experienceCount,
        experienceOnly: true,
        showExperienceLink: true,
        href: experienceHref || `#procedures/company?company=${encodeURIComponent(acc.key)}`,
        experienceHref,
        score: score + boost,
      });
      continue;
    }

    const sortedYears = [...acc.yearRows.values()].sort((a, b) => b.year - a.year);
    const allYears = sortedYears.map(row => row.year);
    sortedYears.forEach((row, idx) => {
      companies.push({
        kind: 'company',
        key: acc.key,
        name: row.name,
        companyLogo: acc.companyLogo,
        year: row.year,
        years: allYears,
        totalHired: row.totalHired,
        highestCtc: row.highestCtc,
        experienceCount: acc.experienceCount,
        experienceOnly: false,
        showExperienceLink: idx === 0 && acc.experienceCount > 0,
        href: batchRouteHref(`company/${encodeURIComponent(acc.key)}`, row.year),
        experienceHref,
        score: score + boost,
      });
    });
  }
  companies.sort((a, b) =>
    b.score - a.score
    || a.name.localeCompare(b.name)
    || (b.year ?? 0) - (a.year ?? 0)
    || b.totalHired - a.totalHired);

  // Candidates across all loaded batches.
  const seenCandidates = new Set<string>();
  const candidates: SearchCandidateResult[] = [];
  for (const { year, statistics } of orderedBatches) {
    for (const candidate of statistics.candidates) {
      const score = candidateMatchScore(candidate, query, normalizedQuery);
      if (score <= 0) continue;
      const dedupeKey = `${year}:${candidate.roll}:${canonicalCompanyKey(candidate.companyKey)}:${candidate.role}`;
      if (seenCandidates.has(dedupeKey)) continue;
      seenCandidates.add(dedupeKey);
      candidates.push({
        kind: 'candidate',
        year,
        name: candidate.name,
        roll: candidate.roll,
        role: candidate.role,
        branch: candidate.branch,
        company: candidate.company,
        companyKey: companyBrowseKey(candidate.companyKey),
        ctc: candidate.ctc,
        href: batchRouteHref(`company/${encodeURIComponent(companyBrowseKey(candidate.companyKey))}`, year),
        score: score + (year - 2025) * 5,
      });
    }
  }
  candidates.sort((a, b) => b.score - a.score || b.year - a.year || a.name.localeCompare(b.name));

  // Unique roles across all 3 years.
  type RoleAcc = {
    role: string;
    years: Set<number>;
    count: number;
    companies: Set<string>;
    companyItems: Map<string, { key: string; name: string; companyLogo?: string }>;
    primaryYear: number;
  };
  const roleMap = new Map<string, RoleAcc>();
  for (const { year, statistics } of orderedBatches) {
    for (const candidate of statistics.candidates) {
      const role = candidate.role.trim();
      if (!role) continue;
      const key = normalizeSearch(role);
      if (!key) continue;
      let acc = roleMap.get(key);
      if (!acc) {
        acc = { role, years: new Set(), count: 0, companies: new Set(), companyItems: new Map(), primaryYear: year };
        roleMap.set(key, acc);
      }
      acc.years.add(year);
      acc.count++;
      if (candidate.company) acc.companies.add(candidate.company);
      if (candidate.companyKey || candidate.company) {
        const cKey = canonicalCompanyKey(candidate.companyKey || candidate.company);
        if (!acc.companyItems.has(cKey)) {
          const info = companyMap.get(cKey);
          acc.companyItems.set(cKey, {
            key: cKey,
            name: info?.name || canonicalCompanyName(cKey, candidate.company),
            companyLogo: info?.companyLogo,
          });
        }
      }
      if (year > acc.primaryYear) acc.primaryYear = year;
    }
  }
  const roles: SearchRoleResult[] = [];
  for (const acc of roleMap.values()) {
    const score = roleMatchScore(acc.role, normalizedQuery);
    if (score <= 0) continue;
    roles.push({
      kind: 'role',
      role: acc.role,
      years: [...acc.years].sort((a, b) => b - a),
      count: acc.count,
      companies: [...acc.companies].slice(0, 3),
      companyItems: [...acc.companyItems.values()].slice(0, 3),
      primaryYear: acc.primaryYear,
      href: batchRouteHref('candidates', acc.primaryYear),
      score,
    });
  }
  roles.sort((a, b) => b.score - a.score || b.count - a.count || a.role.localeCompare(b.role));

  // Published experience posts / writing blogs.
  const seenPosts = new Set<string>();
  const experiences: SearchExperienceResult[] = [];
  for (const post of experiencePosts) {
    if (!post.published || !post.id || seenPosts.has(post.id)) continue;
    const score = experienceMatchScore(post, normalizedQuery);
    if (score <= 0) continue;
    seenPosts.add(post.id);
    const companyKey = canonicalCompanyKey(post.companyKey);
    experiences.push({
      kind: 'experience',
      id: post.id,
      companyKey,
      companyName: canonicalCompanyName(companyKey, post.companyName),
      companyLogo: post.companyLogo,
      title: postTitle(post),
      role: post.role || '',
      year: post.appearanceYear ?? null,
      href: `#procedures/${encodeURIComponent(post.id)}`,
      score,
    });
  }
  experiences.sort((a, b) => b.score - a.score || (b.year ?? 0) - (a.year ?? 0) || a.title.localeCompare(b.title));

  const trimmedCompanies = companies.slice(0, 12);
  const trimmedCandidates = candidates.slice(0, 8);
  const trimmedRoles = roles.slice(0, 6);
  const trimmedExperiences = experiences.slice(0, 6);

  const looksLikeRoll = /\d{5,}/.test(normalizedQuery.replace(/\s+/g, ''));
  const topCompanyScore = trimmedCompanies[0]?.score ?? 0;
  const topCandidateScore = trimmedCandidates[0]?.score ?? 0;
  const topRoleScore = trimmedRoles[0]?.score ?? 0;

  let sectionOrder: SearchSectionKey[] = ['companies', 'experiences', 'candidates', 'roles'];
  if (looksLikeRoll) {
    sectionOrder = ['candidates', 'companies', 'experiences', 'roles'];
  } else if (topRoleScore >= 900 && topRoleScore > topCompanyScore && topRoleScore >= topCandidateScore) {
    sectionOrder = ['roles', 'candidates', 'companies', 'experiences'];
  } else if (topCandidateScore > 0 && topCandidateScore >= topCompanyScore + 80) {
    sectionOrder = ['candidates', 'companies', 'experiences', 'roles'];
  }

  return {
    companies: trimmedCompanies,
    candidates: trimmedCandidates,
    roles: trimmedRoles,
    experiences: trimmedExperiences,
    sectionOrder,
    total: trimmedCompanies.length + trimmedCandidates.length + trimmedRoles.length + trimmedExperiences.length,
  };
}
