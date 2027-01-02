import { PageShareButton } from '../ui/PageShareButton';
import { branchIcon, companyTypeIcon } from './identities';
import { OtherBatchMatches } from './OtherBatchMatches';
import { SeasonWatch } from './SeasonWatch';
import { InviteWriter } from '../procedures/InviteWriter';
import { trackFilter, trackProductEvent } from '../lib/analytics';
import { companyAnalytics } from '../lib/analytics-events';
import { useAnalyticsContent, useAnalyticsSearch } from '../lib/analytics-hooks';
import { useCompanyExperienceCount } from '../procedures/useCompanyExperiences';
import { CANDIDATE_FOCUS_EVENT, CANDIDATE_FOCUS_STORAGE_KEY } from '../search/global-search';
import { canonicalCompanyKey, companyBrowseKey } from '../../shared/company-identity';
import { highestCtcCompanies, recordedSelectionCtc } from '../../shared/statistics';
import { companyMatchScore, matchesSearch } from '../../shared/search';
import { CompanyIdentity, CompanyLogo } from './CompanyIdentity';
import { AppIcon } from '../ui/AppIcon';
import { useEffect, useState } from 'react';
import { pageHref } from '../app/page-state';
import { storedPage, usePersistentPage } from './use-persistent-page';

import { CandidateLinkedIn } from './CandidateLinkedIn';
import type { Announcement } from '../../shared/dataset';
import type { Branch, Candidate, Company, Statistics } from '../../shared/statistics';
import { ColumnChart, Donut, Empty, LineChart, RankedBars, Section, Stat, Table, Tag, academicYear, routeHref, companyHref, date, money, type Column } from './components';

const campusLabel = (records: Announcement[]) => [...new Set(records.flatMap(p => p.campus ? [p.campus] : p.company.normalized_name === 'google' ? ['Off campus'] : []))].join(' / ');
const PAGE_SIZE = 25;
function Pagination({ page, total, onChange: applyPage, iconControls = false }: { page: number; total: number; onChange: (page: number) => void; iconControls?: boolean }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const onChange = (next: number) => { trackProductEvent('pagination', { action_type: next > page ? 'next' : 'previous' }); applyPage(next); };
  return total > PAGE_SIZE ? <nav className={iconControls ? 'pagination pagination-icons' : 'pagination'} aria-label="Table pages">
    <span role="status">{(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}</span>
    <button type="button" aria-label="Previous" title="Previous page" disabled={page === 1} onClick={() => onChange(page - 1)}>
      {iconControls ? <AppIcon name="chevronLeft" /> : 'Previous'}
    </button>
    <span>Page {page} of {pages}</span>
    <button type="button" aria-label="Next" title="Next page" disabled={page === pages} onClick={() => onChange(page + 1)}>
      {iconControls ? <AppIcon name="chevronRight" /> : 'Next'}
    </button>
  </nav> : null;
}
const ctcLabel = (p: Announcement) => p.compensation.ctc_value_lpa !== null ? money(p.compensation.ctc_value_lpa) : p.compensation.ctc_text || 'Not available';
const candidateColumns: Column<Candidate>[] = [
  { label: 'Candidate', render: c => <a href={companyHref(c.companyKey)}>{c.name}</a> },
  { label: 'Roll No.', render: c => <span className="mono">{c.roll}</span> },
  { label: 'Branch', render: c => <Tag>{c.branch}</Tag> },
  { label: 'Company', render: c => <a href={companyHref(c.companyKey)}><CompanyIdentity companyKey={c.companyKey} name={c.company} /></a> },
  { label: 'Role', render: c => c.role || "Not provided" },
  { label: 'CTC', render: c => c.ctc === null ? c.ctcText || 'Not available' : money(c.ctc), numeric: true },
  { label: 'Date', render: c => date(c.date) },
];
const announcementColumns: Column<Announcement>[] = [
  { label: 'Date', render: p => date(p.result.declared_date) },
  { label: 'Company', primary: true, render: p => <a href={companyHref(p.company.normalized_name)}><CompanyIdentity companyKey={p.company.normalized_name} name={p.company.name} /></a> },
  { label: 'Type', render: p => <Tag>{p.company.type}</Tag> },
  { label: 'Role(s)', render: p => p.roles.join(' / ') || 'Not provided' },
  { label: 'CTC', render: ctcLabel, numeric: true },
  { label: 'Hired', render: p => p.hiring.students_hired, numeric: true },
];
const announcements = (s: Statistics) => s.companies.flatMap(c => c.announcements);
function SourceDetails({ announcement: p }: { announcement: Announcement }) {
  const email = p.source.email as { source_file?: string; pages?: number[] } | undefined;
  const rows = p.source.report_rows as { serial: number; employer: string }[] | undefined;
  return <>{email && <><br />Matched email: {email.source_file}, pages {email.pages?.join(', ')}</>}{rows && <><br />Report row(s): {rows.map(r => r.serial).join(', ')} · Original employer label(s): {[...new Set(rows.map(r => r.employer))].join('; ')}</>}</>;
}
export function Progress({ statistics: s }: { statistics: Statistics }) {
  const [series, setSeries] = useState<'reported' | 'selections' | 'unique'>(s.summary.reportedCounter === null ? 'selections' : 'reported');
  const label = { reported: 'Source-reported cumulative placements (missing counters excluded)', selections: 'Calculated cumulative selections', unique: 'Calculated unique students placed' }[series];
  const points = s.timeline.flatMap(p => {
    const value = series === 'reported' ? p.reportedCumulative : series === 'unique' ? p.uniqueStudents : p.selections;
    return value === null ? [] : [{ ...p, value }];
  });
  return <><div className="chart-controls" aria-label="Timeline metric">{(['reported', 'selections', 'unique'] as const).map(key => <button key={key} className={'chip ' + (series === key ? 'active' : '')} aria-pressed={series === key} onClick={() => { if (key !== series) trackFilter('timeline_metric', true); setSeries(key); }}>{key === 'reported' ? 'TPO counter' : key === 'unique' ? 'Unique students' : 'Selections'}</button>)}</div><LineChart points={points} label={label} /></>;
}
export function Overview({ statistics: s }: { statistics: Statistics }) {
  const m = s.summary;
  const recorded = recordedSelectionCtc(s.candidates);
  const totalCtc = recorded.totalLpa !== null && recorded.totalLpa >= 100
    ? `₹${(recorded.totalLpa / 100).toFixed(2)} crore`
    : money(recorded.totalLpa);
  const topHiring = [...s.companies].sort((a, b) => b.totalHired - a.totalHired).slice(0, 8);
  const topCtc = highestCtcCompanies(s.companies);
  const recent = announcements(s).filter(p => p.result.declared_date !== null).sort((a, b) => (b.result.declared_date ?? "").localeCompare(a.result.declared_date ?? "")).slice(0, 10);
  return <>
    <section className="hero"><div className="eyebrow">AY {academicYear(s.batch.year)} · {m.announcements} {s.batch.year === 2025 ? "placement record groups" : "TPO announcements"}</div><h1 className="hero-title">Placement Statistics<br />@ KJSCE '{String(s.batch.year).slice(-2)}</h1></section>
    <div className={s.batch.registeredStudents === null ? "statgrid overview-grid overview-no-registration" : "statgrid overview-grid"}>
      {s.batch.registeredStudents !== null && <Stat value={s.batch.registeredStudents ?? 'Not available'} label={s.batch.degreeScope === "UG" ? "UG students registered" : "B.Tech students registered"} />}
      <Stat value={<span className="placed-total">{m.uniqueStudents}</span>} label={s.batch.degreeScope === "UG" ? "Unique UG students placed" : "Unique B.Tech students placed"} />
      {s.batch.registeredStudents !== null && <Stat value={m.placementRate === null ? 'Not available' : m.placementRate.toFixed(1) + '%'} label="Placement rate" />}
      <Stat value={m.reportedCounter ?? 'Not available'} label="Confirmed cumulative placements" extra="TPO running counter · latest confirmed" />
      <Stat value={m.announcements} label={s.batch.year === 2025 ? "Placement record groups" : "Placement announcements"} extra={`${date(m.firstDate, true)} → ${date(m.latestDate, true)}`} />
      <Stat value={m.selections} label="Candidate selections recorded" extra={s.batch.year === 2025 ? "final report rows · includes off-campus" : "across announcements · not unique students"} />
      <Stat value={m.companies} label="Companies represented" extra={`${s.types.length} company types`} />
      <Stat value={money(m.highestCtc)} label="Highest CTC" extra={topCtc[0]?.name} />
      <Stat value={money(m.avgCtc)} label="Average CTC" extra={`across ${m.ctcCoverage} valued ${s.batch.ctcWeighting === "selection" ? "selection rows" : "announcements"}`} />
      <Stat value={money(m.medianCtc)} label="Median CTC" extra={`across ${m.ctcCoverage} valued ${s.batch.ctcWeighting === "selection" ? "selection rows" : "announcements"}`} />
      <Stat value={topHiring[0]?.name ?? 'Not available'} label="Top recruiter" extra={`${topHiring[0]?.totalHired ?? 0} selections`} />
      <Stat value={date(m.latestDate)} label="Most recent result" extra={recent[0]?.company.name} />
    </div>
    <p className="overview-ctc-summary"><span>Total recorded annual CTC</span><strong>{totalCtc}</strong>
      <small>{recorded.coverage} of {m.selections} selections covered</small></p>
    <Section title="Placement Progress" note="Season timeline">
      <div className={s.batch.year === 2027 ? 'overview-progress-grid' : undefined}>
        <LineChart points={s.timeline.map(point => ({ ...point, value: point.uniqueStudents }))} label="Calculated unique students placed" />
        {s.batch.year === 2027 && <SeasonWatch />}
      </div>
    </Section>
    <Section title="Companies at a glance"><div className="grid2"><div><h3 className="section-title">Top Hiring Companies</h3><RankedBars unit={s.batch.year === 2025 ? 'sel.' : 'hired'} rows={topHiring.map(c => ({ label: c.name, companyKey: c.key, value: c.totalHired, href: companyHref(c.key), detail: campusLabel(c.announcements) }))} /></div><div><h3 className="section-title">Highest CTCs · {s.batch.year === 2025 ? 'Report packages' : 'Highest per company'}</h3><RankedBars unit="LPA" format={n => n.toFixed(2)} rows={topCtc.map(c => ({ label: c.name, companyKey: c.key, value: c.highestCtc!, href: companyHref(c.key), detail: campusLabel(c.announcements) }))} /></div></div></Section>
    <details className="recent-results"><summary>{s.batch.year === 2025 ? "Recent results" : "Recent announcements"}<span>Latest {recent.length}</span></summary><Table rows={recent} columns={announcementColumns} rowKey={p => p.placement_id} /></details>
    <Section title="Roles & Company Mix"><div className="grid2"><div><h3 className="section-title">Popular roles</h3><RankedBars rows={s.roles.slice(0, 7).map(r => ({ ...r, href: routeHref("candidates") }))} /></div><div><h3 className="section-title">Company Mix · Unique companies</h3><Donut rows={s.types} label="Company types" iconFor={companyTypeIcon} /></div></div></Section>
  </>;
}

export interface CompanyFilters { search: string; type: string; ctc: string; sort: { key: string; direction: 'asc' | 'desc' }; }
export const initialCompanyFilters: CompanyFilters = { search: '', type: 'ALL', ctc: 'ALL', sort: { key: 'date', direction: 'desc' } };
const companySortTipKey = 'statistics-company-sort-tip-seen';
let companySortTipSeen = false;

export function Companies({ statistics: s, filters, setFilters }: { statistics: Statistics; filters: CompanyFilters; setFilters: (next: CompanyFilters) => void }) {
  const [showSortTip, setShowSortTip] = useState(false);
  useEffect(() => {
    if (companySortTipSeen || !window.matchMedia('(min-width: 721px)').matches) return;
    try {
      if (localStorage.getItem(companySortTipKey)) return;
      localStorage.setItem(companySortTipKey, '1');
    } catch { }
    companySortTipSeen = true;
    setShowSortTip(true);
  }, []);
  const searchTrimmed = filters.search.trim();
  const scored = s.companies.map(c => {
    if (filters.type !== 'ALL' && c.type !== filters.type) return null;
    const value = c.highestCtc;
    if (filters.ctc !== 'ALL') {
      if (value === null) return null;
      if (filters.ctc === '<5L' && value >= 5 || filters.ctc === '5–10L' && (value < 5 || value >= 10) || filters.ctc === '10–15L' && (value < 10 || value >= 15) || filters.ctc === '15L+' && value < 15) return null;
    }
    const score = searchTrimmed ? companyMatchScore(c, searchTrimmed) : 1;
    if (score <= 0) return null;
    return { company: c, score };
  }).filter((item): item is { company: Company; score: number } => item !== null);

  const sortValue = (c: Company) => {
    const values: Record<string, string | number> = {
      name: c.name, type: c.type, ctc: c.highestCtc ?? -1, hired: c.totalHired,
      roles: c.roles.join(', '), date: c.lastDate ?? '', announcements: c.announcements.length,
    };
    return values[filters.sort.key] ?? c.name;
  };
  scored.sort((a, b) => {
    if (searchTrimmed && a.score !== b.score) {
      return b.score - a.score;
    }
    const av = sortValue(a.company), bv = sortValue(b.company);
    return (av < bv ? -1 : av > bv ? 1 : a.company.name.localeCompare(b.company.name)) * (filters.sort.direction === 'asc' ? 1 : -1);
  });
  const rows = scored.map(item => item.company);
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const [page, setPage] = usePersistentPage(`statistics-companies-page:${s.batch.year}`, [routeHref('companies', s.batch.year)], totalPages);
  useAnalyticsSearch('companies', filters.search, rows.length);
  const set = (next: Partial<CompanyFilters>) => {
    if (next.type !== undefined && next.type !== filters.type) trackFilter('company_category', next.type !== 'ALL', String(companyAnalytics('', next.type).company_category));
    if (next.ctc !== undefined && next.ctc !== filters.ctc) trackFilter('salary', next.ctc !== 'ALL');
    if (next.sort) trackFilter('sort', true);
    setPage(1); setFilters({ ...filters, ...next });
  };
  const currentPage = Math.min(page, totalPages);

  useEffect(() => {
    let returnKey: string | null = null;
    try {
      returnKey = sessionStorage.getItem('return-company-key');
    } catch { }
    if (!returnKey) return;
    const index = rows.findIndex(company => company.key === returnKey);
    const returnPage = index >= 0 ? Math.floor(index / PAGE_SIZE) + 1 : currentPage;
    if (returnPage !== currentPage) { setPage(returnPage); return; }
    try { sessionStorage.removeItem('return-company-key'); } catch { }
    requestAnimationFrame(() => {
      const row = document.getElementById(`row-${returnKey}`);
      if (row) {
        row.scrollIntoView({ block: 'center', behavior: 'instant' });
        row.querySelector<HTMLAnchorElement>('a')?.focus({ preventScroll: true });
      }
    });
  }, [currentPage, rows, setPage]);

  const columns: Column<Company>[] = [
    { label: 'Company', sort: 'name', render: c => {
      const campus = s.batch.year === 2027 ? campusLabel(c.announcements) : '';
      return <div className="company-cell">
        <a href={companyHref(c.key)}><CompanyIdentity companyKey={c.key} name={c.name} /></a>
        {campus && <span className="company-cell-campus">{campus}</span>}
      </div>;
    } },
    { label: 'Type', sort: 'type', render: c => <Tag>{c.type}</Tag> },
    { label: 'Highest CTC', sort: 'ctc', numeric: true, render: c => money(c.highestCtc) },
    { label: s.batch.year === 2025 ? 'Selections' : 'Students Hired', sort: 'hired', numeric: true, render: c => c.totalHired },
    { label: 'Roles', sort: 'roles', render: c => <>{c.roles.slice(0, 2).join(', ') || 'Not provided'}{c.roles.length > 2 && <span className="cell-sub"> +{c.roles.length - 2} more</span>}</> },
    { label: 'Latest Result', sort: 'date', render: c => date(c.lastDate) },
    { label: s.batch.year === 2025 ? 'Record groups' : 'Announcements', sort: 'announcements', numeric: true, render: c => c.announcements.length },
  ];
  const sortOptions = columns.flatMap(({label, sort: key, numeric}) => {
    if (!key) return [];
    const [ascending, descending] = key === 'date' ? ['Oldest first', 'Newest first']
      : numeric ? ['Low to high', 'High to low'] : ['A–Z', 'Z–A'];
    return [
      {value: `${key}:asc`, label: `${label} (${ascending})`, sort: {key, direction: 'asc' as const}},
      {value: `${key}:desc`, label: `${label} (${descending})`, sort: {key, direction: 'desc' as const}},
    ];
  });
  const changeSort = (sort: CompanyFilters['sort']) => {
    setShowSortTip(false);
    set({ sort });
  };
  return <Section title="Companies" note={`${s.companies.length} companies represented`}>
    <div className="company-table-controls" role="group" aria-label="Company filters">
      <label className="company-search-field">Search companies<div className="search-box"><AppIcon name="search" /><input aria-label="Search companies" placeholder="Search company or role…" value={filters.search} onChange={e => set({ search: e.target.value })} /></div></label>
      <label>Company type<select className="filter" aria-label="Company type" value={filters.type} onChange={e => set({ type: e.target.value })}><option value="ALL">All types</option>{s.types.map(t => <option key={t.label}>{t.label}</option>)}</select></label>
      <label className="statistics-salary-filter">Salary range<select value={filters.ctc} onChange={event => set({ ctc: event.target.value })}>{['ALL', '<5L', '5–10L', '10–15L', '15L+'].map(value => <option key={value} value={value}>{value === 'ALL' ? 'All ranges' : value}</option>)}</select></label>
      <label className="company-sort-field">Sort by
        <select value={`${filters.sort.key}:${filters.sort.direction}`} onChange={event => {
          const option = sortOptions.find(item => item.value === event.target.value);
          if (option) changeSort(option.sort);
        }}>
          {sortOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
      <div className="result-count" role="status">{rows.length} / {s.companies.length}</div>
    </div>
    {showSortTip && <div className="company-sort-tip">
      <span className="sort-tip-icon" aria-hidden="true">↕</span>
      <span role="status"><strong>Sort by any column</strong> Select a heading again to reverse the order.</span>
      <button type="button" aria-label="Dismiss sorting tip" onClick={event => {
        event.currentTarget.parentElement?.nextElementSibling?.querySelector('button')?.focus();
        setShowSortTip(false);
      }}>×</button>
    </div>}
    {!rows.length && searchTrimmed ? <OtherBatchMatches year={s.batch.year} query={searchTrimmed} kind="companies" /> : <Table rows={rows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)} columns={columns} rowHref={c => companyHref(c.key)} rowKey={c => c.key} sort={filters.sort} onSort={key => {
      changeSort({
        key,
        direction: key === filters.sort.key ? (filters.sort.direction === 'asc' ? 'desc' : 'asc') : ['name', 'type', 'roles'].includes(key) ? 'asc' : 'desc',
      });
    }} />}
    <Pagination page={currentPage} total={rows.length} onChange={setPage} iconControls />
  </Section>;
}
export function CompanyDetail({ company: c, year }: { company: Company | undefined; year: number }) {
  useAnalyticsContent('company', c?.key, c?.key ?? '', c?.type);
  useEffect(() => {
    if (c?.key) {
      try { sessionStorage.setItem('return-company-key', c.key); } catch { }
    }
  }, [c?.key]);
  useEffect(() => {
    if (!c?.key) return;
    const companyCanonical = companyBrowseKey(c.key);
    let highlightTimer: number | undefined;
    const scrollToCandidate = (target: { year?: number; companyKey?: string; roll?: string; name?: string } | null) => {
      if (!target || target.year !== year || companyBrowseKey(target.companyKey || '') !== companyCanonical) return;
      const roll = String(target.roll || '').trim();
      const nameLower = String(target.name || '').trim().toLowerCase();
      requestAnimationFrame(() => {
        const rows = Array.from(document.querySelectorAll<HTMLTableRowElement>('.announcement-block tbody tr'));
        const matched = rows.find(row => {
          const rowId = row.id || '';
          if (roll && rowId.startsWith(`row-${roll}-`)) return true;
          const cellName = row.querySelector('.candidate-row-name')?.textContent?.trim().toLowerCase();
          return Boolean(nameLower && cellName === nameLower);
        });
        if (!matched) return;
        try { sessionStorage.removeItem(CANDIDATE_FOCUS_STORAGE_KEY); } catch { }
        for (const previous of document.querySelectorAll('.announcement-block tbody tr.is-search-highlight')) {
          previous.classList.remove('is-search-highlight');
        }
        matched.scrollIntoView({ block: 'center', behavior: 'smooth' });
        matched.classList.add('is-search-highlight');
        window.clearTimeout(highlightTimer);
        highlightTimer = window.setTimeout(() => matched.classList.remove('is-search-highlight'), 2600);
      });
    };
    try {
      const stored = JSON.parse(sessionStorage.getItem(CANDIDATE_FOCUS_STORAGE_KEY) || 'null');
      scrollToCandidate(stored);
    } catch { }
    const onFocusCandidate = (event: Event) => {
      scrollToCandidate((event as CustomEvent<{ year?: number; companyKey?: string; roll?: string; name?: string }>).detail);
    };
    window.addEventListener(CANDIDATE_FOCUS_EVENT, onFocusCandidate);
    return () => {
      window.removeEventListener(CANDIDATE_FOCUS_EVENT, onFocusCandidate);
      window.clearTimeout(highlightTimer);
    };
  }, [c?.key, year]);
  const backHref = pageHref(routeHref('companies', year), storedPage(`statistics-companies-page:${year}`));
  const { hasExperiences } = useCompanyExperienceCount(c?.key);
  if (!c) return <Empty title="Company not found"><a href={backHref}>← Back to Companies</a></Empty>;
  return <Section title="Company Details" note="Chronological · earliest first"><a className="back-link" href={backHref}>← All Companies</a>
    <div className="detail-head"><div className="company-detail-identity"><div className="company-detail-copy"><div className="eyebrow">{c.type}</div><div className="company-title-row"><CompanyLogo companyKey={c.key} name={c.name} size="large" /><h1 className="detail-name">{c.name}</h1></div><div className="detail-tags">{campusLabel(c.announcements) && <Tag>{campusLabel(c.announcements)}</Tag>}{c.roles.map(r => <Tag key={r}>{r}</Tag>)}</div><div className="company-detail-actions">
      <InviteWriter company={c.key === 'oracle' ? { key: c.key, name: 'Oracle' } : c} />
      <PageShareButton target={{ view: 'company', key: c.key, year }} />
      {hasExperiences && <a className="action-button company-experience-link" href={`#procedures/company?company=${encodeURIComponent(canonicalCompanyKey(c.key))}`}><AppIcon name="book" /><span>View hiring experiences</span><AppIcon name="arrow" /></a>}
    </div></div></div><div className="detail-stats">{[[money(c.highestCtc), 'Highest CTC'], [c.totalHired, c.announcements.some(p => p.campus) ? 'Selections' : 'Students hired'], [date(c.lastDate, true), 'Latest result'], [c.branches.join(', '), 'Branches hired']].map(([value, label]) => <div className="detail-stat" key={label}><div className="v">{value}</div><div className="l">{label}</div></div>)}</div></div>
    <div className="company-candidates-heading"><h2>Selected candidates</h2><p>Selections are grouped by placement announcement below.</p><aside className="company-contacts" aria-labelledby="company-contacts-title"><div><h3 id="company-contacts-title">Alumni contacts</h3><p>LinkedIn profiles appear beside available names.</p></div></aside></div>
    {c.announcements.map(p => <article className="announcement-block" key={p.placement_id}>{companyBrowseKey(c.key) === 'oracle' ? <div className="announcement-head announcement-head--employer">
      <div className="announcement-employer">
        <h3>{p.company.name}</h3>
        <div className="announcement-employer-role"><span>{p.roles.join(' / ') || 'Role not provided'}</span>{campusLabel([p]) && <Tag>{campusLabel([p])}</Tag>}</div>
      </div>
      <div className="announcement-employer-result"><span className="a-date">{date(p.result.declared_date, true)}</span><span className="a-ctc">{ctcLabel(p)}</span></div>
    </div> : <div className="announcement-head"><div className="a-date">{date(p.result.declared_date, true)}</div><div className="a-role">{p.roles.join(' / ') || 'Role not provided'}{campusLabel([p]) && <Tag>{campusLabel([p])}</Tag>}</div><div className="a-ctc">{ctcLabel(p)}</div></div>}<Table rows={p.candidates} rowKey={(candidate, index) => `${candidate.roll_number}-${index}`} columns={[
      { label: 'Candidate', render: row => <><span className='candidate-row-name'>{row.name}</span><span className='candidate-mobile-details'>{[row.branch, `Roll ${row.roll_number}`].filter(Boolean).join(' · ')}</span></> }, { label: 'LinkedIn', render: row => <CandidateLinkedIn roll={row.roll_number} name={row.name} year={year} /> }, { label: 'Roll No.', render: row => <span className="mono">{row.roll_number}</span> }, { label: 'Branch', render: row => <Tag>{row.branch}</Tag> }, { label: 'Role', render: row => row.role || "Not provided" },
    ]} /></article>)}
    <details className="company-source-details"><summary>Sources &amp; data notes</summary><p>Reported selections can include repeat selections. Unknown packages, dates and roles stay marked as unavailable.</p>{c.announcements.map(p => <article key={p.placement_id}><h3>{date(p.result.declared_date, true)} · {p.roles.join(' / ') || 'Placement result'}</h3>{p.notes && <p>{p.notes}</p>}<p className="methodology announcement-provenance">Reference: {p.placement_id}<br />Source: {p.source.source_file}{p.source.pages.length > 0 && `, pages ${p.source.pages.join(', ')}`}<SourceDetails announcement={p} /><br />Reported running total: {p.hiring.placement_count ?? 'Unavailable'} · {p.hiring.students_hired} selections</p></article>)}</details>
  </Section>;
}

export function Branches({ statistics: s, selected, onCandidates }: { statistics: Statistics; selected?: string; onCandidates: (branch: string) => void }) {
  const branch = selected ? s.branches.find(b => b.branch === selected) : s.branches[0];
  if (!branch) return <Empty title="Branch not found"><a href={routeHref("branches")}>← All Branches</a></Empty>;
  const columns: Column<Branch>[] = [
    { label: 'Branch', render: b => <a href={routeHref('branches/' + encodeURIComponent(b.branch))}><span className="branch-identity"><AppIcon name={branchIcon(b.branch)} />{b.branch}</span></a> },
    { label: 'Selections', numeric: true, render: b => b.selections }, { label: 'Unique Students', numeric: true, render: b => b.uniqueStudents },
    { label: 'Share', numeric: true, render: b => b.pctOfTotal.toFixed(1) + '%' }, { label: 'Companies', numeric: true, render: b => b.companiesCount },
    { label: 'Highest CTC', numeric: true, render: b => money(b.highestCtc) }, { label: 'Average CTC', numeric: true, render: b => money(b.avgCtc) },
    { label: 'Median CTC', numeric: true, render: b => money(b.medianCtc) },
    { label: 'Top Hiring Company', render: b => `${b.companyRanking[0]?.label ?? 'Not available'} (${b.companyRanking[0]?.value ?? 0})` },
  ];
  return <><Section title="Branch statistics" note={`${s.summary.selections} selections · ${s.summary.uniqueStudents} unique students · ${s.summary.multiSelectedStudents} students selected more than once`}><Table rows={s.branches} columns={columns} rowKey={b => b.branch} /><p className="methodology">Branch shares count selections. Branch average/median CTC are selection-weighted and exclude unknown compensation.</p></Section>
    <Section title="Branch Breakdown" note="Select a branch for a full breakdown"><div className="branch-chip-row">{s.branches.map(b => <a className={'branch-chip ' + (b.branch === branch.branch ? 'active' : '')} href={routeHref('branches/' + encodeURIComponent(b.branch))} key={b.branch}><div className="bc-name branch-identity"><AppIcon name={branchIcon(b.branch)} />{b.branch}</div><div className="bc-count"><span>{b.selections} selections</span><span className="bc-sep" aria-hidden="true"> · </span><span>{b.uniqueStudents} students</span></div></a>)}</div><h1 className="detail-name">{branch.branch}</h1><div className="statgrid"><Stat value={branch.selections} label="Selections" /><Stat value={branch.uniqueStudents} label="Unique students" /><Stat value={branch.companiesCount} label="Companies hired" /><Stat value={money(branch.highestCtc)} label="Highest CTC" /></div></Section>
    <Section title="Companies & Roles"><div className="grid2"><div><h3 className="section-title">Top Hiring Companies</h3><RankedBars rows={branch.companyRanking.slice(0, 8).map(r => ({ ...r, companyKey: s.companies.find(c => c.name === r.label)?.key, href: companyHref(s.companies.find(c => c.name === r.label)?.key ?? '') }))} /></div><div><h3 className="section-title">Top Roles</h3><Donut rows={branch.roleRanking.slice(0, 6)} label="Top six branch roles" /></div></div></Section>
    <Section title={`CTC Distribution · ${branch.branch}`} note={`${branch.ctcCoverage} selections with confirmed CTC`}><ColumnChart rows={branch.histogram} label="Selection-weighted branch CTC distribution" /></Section>
    <Section title={`${branch.branch} Candidates`} note="All recorded selections"><div className="desktop-only-table"><Table rows={[...branch.candidates].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))} columns={candidateColumns} rowKey={(c, i) => `${c.placementId}-${c.roll}-${i}`} /></div><a className="branch-candidates-cta" href={`${routeHref("candidates")}?page=1`} onClick={() => onCandidates(branch.branch)}><span>View all {branch.selections} {branch.branch} candidates by name, company &amp; CTC</span><span className="bc-arrow">→</span></a></Section>
  </>;
}

export interface CandidateFilters { search: string; role: string | null; campus?: string; }
export function Candidates({ statistics: s, filters, setFilters }: { statistics: Statistics; filters: CandidateFilters; setFilters: (next: CandidateFilters) => void }) {
  const candidates = s.candidates.map(c => ({ ...c, campus: c.campus ?? (c.companyKey === 'google' ? 'Off campus' : undefined) }));
  const hasCampus = candidates.some(c => c.campus);
  const filtered = candidates.filter(c => (!filters.campus || filters.campus === 'ALL' || c.campus === filters.campus) && (!filters.role || c.role === filters.role) && matchesSearch(`${c.name} ${c.roll} ${c.branch} ${c.company} ${c.role}`, filters.search));
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const [page, setPage] = usePersistentPage(`statistics-candidates-page:${s.batch.year}`, [routeHref('candidates', s.batch.year), routeHref('explore', s.batch.year), routeHref('explore/candidates', s.batch.year)], pages);
  const currentPage = Math.min(page, pages);
  useAnalyticsSearch('candidates', filters.search, filtered.length);
  const update = (next: CandidateFilters) => {
    if (next.role !== filters.role) trackFilter('role', Boolean(next.role));
    if (next.campus !== filters.campus) trackFilter('campus', Boolean(next.campus && next.campus !== 'ALL'));
    setPage(1); setFilters(next);
  };
  const topRoles = s.roles.slice(0, 10);
  const extraActiveRole = filters.role && !topRoles.some(r => r.label === filters.role)
    ? { label: filters.role, value: filtered.length }
    : null;
  return <Section title="Candidates and roles" note={`${s.summary.selections} candidate selections recorded (not unique students)`}>
    <div className="role-summary">{extraActiveRole && <button key={extraActiveRole.label} className="role-chip active" aria-pressed="true" onClick={() => update({ ...filters, role: null, search: '' })}><span>{extraActiveRole.label}</span><span className="rc-n">{extraActiveRole.value}</span></button>}{topRoles.map(r => <button key={r.label} className={'role-chip ' + (filters.role === r.label ? 'active' : '')} aria-pressed={filters.role === r.label} onClick={() => update({ ...filters, role: filters.role === r.label ? null : r.label, search: '' })}><span>{r.label}</span><span className="rc-n">{r.value}</span></button>)}</div>
    <div className="controls"><div className="search-box"><AppIcon name="search" /><input aria-label="Search candidates" placeholder="Search name, roll no., branch, role or company…" value={filters.search} onChange={e => update({ ...filters, search: e.target.value, role: null })} /></div><div className="result-count">{filtered.length} / {s.candidates.length}</div></div>
    {hasCampus && <label className="campus-filter">Campus status <select className="filter" aria-label="Campus status" value={filters.campus ?? 'ALL'} onChange={e => update({ ...filters, campus: e.target.value })}><option value="ALL">All selections</option><option>On campus</option><option>Off campus</option></select></label>}
    {!filtered.length && filters.search.trim() ? <OtherBatchMatches year={s.batch.year} query={filters.search.trim()} kind="candidates" /> : <Table rows={filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)} columns={hasCampus ? [...candidateColumns, { label: 'Campus', render: c => c.campus ?? 'Not provided' }] : candidateColumns} rowKey={(c, i) => `${c.placementId}-${c.roll}-${i}`} />}
    <Pagination page={currentPage} total={filtered.length} onChange={setPage} />
  </Section>;
}
export function Timeline({ statistics: s }: { statistics: Statistics }) {
  return <><Section title="Placement Timeline" note={`${date(s.summary.firstDate, true)} → ${date(s.summary.latestDate, true)}`}><Progress statistics={s} /></Section><Section title={s.batch.year === 2025 ? "Dated Result History" : "Announcement History"} note="Chronological · earliest first"><div className="event-list">{s.timeline.map(p => <a className="event-row" href={companyHref(p.companyKey)} key={p.id}><span className="event-date">{date(p.date, true)}</span><span className="event-company"><CompanyIdentity companyKey={p.companyKey} name={p.company} size="small" /></span><span className="event-hired">+{p.hired} selections</span><span className="event-cum">TPO: {p.reportedCumulative ?? 'Not available'} · Σ selections: {p.selections}</span></a>)}</div></Section></>;
}
export function Insights({ statistics: s }: { statistics: Statistics }) {
  const m = s.summary;
  const top = [...s.companies].sort((a, b) => b.totalHired - a.totalHired)[0];
  const biggest = announcements(s).sort((a, b) => b.hiring.students_hired - a.hiring.students_hired)[0];
  const cards = [
    { label: 'Placement rate', value: m.placementRate === null ? 'Not available' : m.placementRate.toFixed(1) + '%', detail: `${m.uniqueStudents} of ${s.batch.registeredStudents ?? 'unknown'} registered ${s.batch.degreeScope} students` },
    { label: 'Not confirmed placed', value: m.notConfirmedPlaced ?? 'Not available', detail: 'Registration base minus students in published announcements' },
    { label: 'Highest CTC', value: money(m.highestCtc), detail: s.batch.year === 2025 ? 'Final report compensation · includes off-campus' : 'Confirmed announcement compensation' },
    { label: 'Average CTC', value: money(m.avgCtc), detail: `${s.batch.ctcWeighting === "selection" ? "Selection" : "Announcement"}-weighted · ${m.ctcCoverage} known values` },
    { label: 'Median CTC', value: money(m.medianCtc), detail: `${s.batch.ctcWeighting === "selection" ? "Selection" : "Announcement"}-weighted · unknown/mixed bands excluded` },
    { label: 'Top recruiter', value: top?.name ?? 'Not available', detail: `${top?.totalHired ?? 0} selections across ${top?.announcements.length ?? 0} announcements` },
    { label: 'Most common role', value: s.roles[0]?.label ?? 'Not available', detail: `${s.roles[0]?.value ?? 0} selections` },
    { label: 'Most common company type', value: s.types[0]?.label ?? 'Not available', detail: `${s.types[0]?.value ?? 0} unique companies` },
    { label: 'Largest branch by selections', value: s.branchRanking[0]?.label ?? 'Not available', detail: `${s.branchRanking[0]?.value ?? 0} selections` },
    { label: 'Companies hiring 2+ branches', value: m.multiBranchCompanies, detail: `of ${m.companies} companies` },
    { label: s.batch.year === 2025 ? 'Largest record group' : 'Largest single announcement', value: biggest?.hiring.students_hired ?? 'Not available', detail: biggest?.company.name ?? 'Not available' },
    { label: 'Companies with tech/software roles', value: m.techCompanies, detail: 'Keyword match on role titles, not an official company classification' },
    { label: 'Distinct roles offered', value: s.roles.length, detail: 'Exact role titles as announced' },
    { label: 'Season span', value: `${date(m.firstDate)}–${date(m.latestDate)}`, detail: 'First to latest declared result' },
  ];
  return <><Section title="Insights" note="Computed from the T&PO dataset"><div className="insight-grid">{cards.map(c => <article className="insight-card" key={c.label}><div className="ic-label">{c.label}</div><div className="ic-value">{c.value}</div><div className="ic-detail">{c.detail}</div></article>)}</div></Section>
    <Section title="Branch & Company Distribution"><div className="grid2"><div><h3 className="section-title">Branch Distribution · Selections</h3><Donut rows={s.branchRanking} label="Selections by branch" iconFor={branchIcon} /><a className="back-link" href={routeHref("branches")}>Full branch breakdown →</a></div><div><h3 className="section-title">Company Type Breakdown</h3><Donut rows={s.types} label="Unique companies by type" iconFor={companyTypeIcon} /></div></div></Section>
    <Section title="CTC Distribution" note={s.batch.ctcWeighting === "selection" ? "Known report selections grouped by package band" : "Announcements grouped by package band"}><ColumnChart rows={s.histogram} label={s.batch.ctcWeighting === "selection" ? "Selection-weighted CTC distribution" : "Announcement-weighted CTC distribution"} /></Section>
    <Section title="Placement Activity by Month" note="Dated result records per month · undated records excluded"><ColumnChart rows={s.months.map(r => ({ ...r, label: new Date(r.label + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }) }))} label="Announcements per month" /></Section>
  </>;
}

export function CareerExplorer({ statistics, view, filters, setFilters }: { statistics: Statistics; view?: string; filters: CandidateFilters; setFilters: (next: CandidateFilters) => void }) {
  const selected = ['timeline', 'insights'].includes(view || '') ? view : 'candidates';
  return <><div className="career-explorer-heading"><h1>Career explorer</h1><p>Find people and roles, understand the hiring timeline, and compare placement outcomes for this batch.</p><nav className="career-explorer-tabs" aria-label="Career explorer views">{[['candidates', 'Candidates & roles'], ['timeline', 'Hiring timeline'], ['insights', 'Insights']].map(([key, label]) => <a key={key} href={routeHref(`explore/${key}`, statistics.batch.year)} aria-current={selected === key ? 'page' : undefined}>{label}</a>)}</nav></div>{selected === 'timeline' ? <Timeline statistics={statistics} /> : selected === 'insights' ? <Insights statistics={statistics} /> : <Candidates statistics={statistics} filters={filters} setFilters={setFilters} />}</>;
}
