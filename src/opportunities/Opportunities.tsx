import { useEffect, useRef, useState } from 'react';
import { deadlinePassed, opportunityDetail, opportunityPreview, type OpportunityDetail, type OpportunityPreview } from '../../shared/opportunities';
import { community } from '../community/community-api';
import { procedureError } from '../procedures/procedures-api';
import { PortalShell } from '../app/Portal';
import { CompanyLogo } from '../dashboard/CompanyIdentity';
import { AppIcon } from '../ui/AppIcon';
import { trackProductEvent } from '../lib/analytics';
import { sampleOpportunities } from './sample-opportunities';
import '../styles/opportunities.css';

export type OpportunityPage<T = OpportunityPreview> = { rows: T[]; next: { id: string; date: number } | null };
type Kind = OpportunityPreview['kind'];

function useOpportunityFeed(enabled = true) {
  const [page, setPage] = useState<OpportunityPage>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void community<OpportunityPage>('listOpportunities').then(next => {
      if (active) setPage(next);
    }, cause => { if (active) setError(procedureError(cause)); });
    return () => { active = false; };
  }, [enabled, revision]);

  async function more() {
    if (!page?.next || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await community<OpportunityPage>('listOpportunities', { cursor: page.next });
      setPage({ ...result, rows: [...page.rows, ...result.rows.filter(row => !page.rows.some(old => old.id === row.id))] });
    } catch (cause) { setError(procedureError(cause)); }
    finally { setBusy(false); }
  }
  return { page, error, busy, more, retry: () => { setError(''); setRevision(value => value + 1); } };
}

function addedLabel(value: number) {
  const day = 86400000;
  const age = Math.max(0, Math.floor((Date.now() + 19800000) / day) - Math.floor((value + 19800000) / day));
  return age === 0 ? 'Added today' : age === 1 ? 'Added yesterday' : 'Added ' + age + ' days ago';
}
function dateLabel(value: string | number) {
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(new Date(value));
}

function companyLabel(row: OpportunityPreview) {
  return <span className="opportunity-company">
    <CompanyLogo companyKey={row.logoKey || row.company.toLowerCase().replace(/[^a-z0-9]+/g, '-')} name={row.company} communityLogo={row.companyLogo} />
    <span>{row.company}</span>
  </span>;
}

export function HomeOpportunityCard() {
  const { page } = useOpportunityFeed();
  const latest = page?.rows.find(row => row.firstPublishedAt && !deadlinePassed(row.deadline));
  return <a className="home-card opportunities-home" href="#opportunities/internships">
    <div><h2>Opportunities</h2><p>Internships and jobs curated by Placd.</p>
      {latest?.firstPublishedAt && <small>{addedLabel(latest.firstPublishedAt)} · {latest.title} at {latest.company}</small>}
    </div><span className="portal-link">Browse opportunities <AppIcon name="arrow" /></span>
  </a>;
}

function Board({ demo, live, requestedKind }: { demo: boolean; live: boolean; requestedKind: string | null }) {
  const feed = useOpportunityFeed(!demo);
  const { error, busy, more, retry } = feed;
  const page = demo ? { rows: sampleOpportunities().map(opportunityPreview), next: null } : feed.page;
  const kind: Kind = requestedKind === 'Job' ? 'Job' : 'Internship';
  const emptyFilters = { year: '', term: '', mode: '', soon: false };
  const [filters, setFilters] = useState(emptyFilters);
  const [draft, setDraft] = useState(emptyFilters);
  const dialog = useRef<HTMLDialogElement>(null);
  const { year, term, mode, soon } = filters;
  const filterCount = [year, kind === 'Internship' && term, mode, soon].filter(Boolean).length;
  const rows = page?.rows.filter(row => !deadlinePassed(row.deadline)) ?? [];
  const years = [...new Set(rows.flatMap(row => row.graduationYears))].sort((a,b) => a-b);
  const visible = rows.filter(row => row.kind === kind &&
    (!year || !row.graduationYears.length || row.graduationYears.includes(Number(year))) &&
    (!term || kind === 'Job' || row.term === term) && (!mode || row.workMode === mode) &&
    (!soon || Boolean(row.deadline && deadlinePassed(row.deadline, Date.now() + 7 * 86400000))));
  function detailHref(row: OpportunityPreview) {
    const query = new URLSearchParams({ kind });
    if (live) query.set('live', '1');
    return '#opportunities/' + encodeURIComponent(row.id) + '?' + query;
  }

  function filterFields(value: typeof filters, update: typeof setFilters) {
    return <>
      <label>Graduating batch<select value={value.year} onChange={event => update({ ...value, year: event.target.value })}><option value="">Any batch</option>{years.map(option => <option key={option}>{option}</option>)}</select></label>
      {kind === 'Internship' && <label>Internship term<select value={value.term} onChange={event => update({ ...value, term: event.target.value })}><option value="">Any term</option><option>Summer</option><option>Semester-long</option><option>Other</option></select></label>}
      <label>Work mode<select value={value.mode} onChange={event => update({ ...value, mode: event.target.value })}><option value="">Any mode</option><option>On-site</option><option>Hybrid</option><option>Remote</option></select></label>
      <button type="button" className="opportunity-closing-filter" aria-pressed={value.soon} onClick={() => update({ ...value, soon: !value.soon })}><AppIcon name="clock" /> Closing within a week</button>
    </>;
  }

  return <>
    <header className="workspace-page-header"><div><h1>{kind === 'Job' ? 'Jobs' : 'Internships'}</h1></div></header>
    {demo && <p className="procedure-note">Local preview · Four fictional listings. <a href={boardHref(kind, true)}>View saved listings</a></p>}
    <div className="opportunity-toolbar">
      <div className="opportunity-filter-header">
        <button className="procedure-extra-filters" type="button" aria-haspopup="dialog"
          onClick={() => { setDraft(filters); dialog.current?.showModal(); }}><AppIcon name="filter" />More filters{filterCount ? ` (${filterCount})` : ''}</button>
      </div>
      <div className="workspace-toolbar opportunity-inline-filters">
        {filterFields(filters, setFilters)}
        <button type="button" className="opportunity-clear-filters" aria-label="Clear filters" title="Clear filters"
          disabled={!filterCount} onClick={() => setFilters(emptyFilters)}><AppIcon name="refresh" /></button>
      </div>
      <dialog className="procedure-filter-sheet" ref={dialog} aria-labelledby="opportunity-filter-title">
        <header className="procedure-sheet-heading"><h2 id="opportunity-filter-title">Filter opportunities</h2>
          <button type="button" aria-label="Close filters" onClick={() => dialog.current?.close()}><AppIcon name="close" /></button>
        </header>
        <div className="procedure-fields">{filterFields(draft, setDraft)}</div>
        <div className="procedure-actions">
          <button type="button" className="opportunity-sheet-reset" onClick={() => setDraft(emptyFilters)}><AppIcon name="refresh" /> Reset filters</button>
          <button type="button" onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="button" className="action-button" onClick={() => { setFilters(draft); dialog.current?.close(); }}>Apply filters</button>
        </div>
      </dialog>
    </div>
    {!page && !error && <p role="status">Loading opportunities…</p>}
    {error && <p role="alert">{error} <button type="button" onClick={() => page ? void more() : retry()}>Retry</button></p>}
    {page && !visible.length && <p>{page.next ? 'No matches on the listings loaded so far.' : 'No open listings match these filters.'}</p>}
    <div className="opportunity-grid">{visible.map(row => <a className="opportunity-preview" href={detailHref(row)} key={row.id}>
      <div className="opportunity-preview-top">{companyLabel(row)}<AppIcon name="arrow" /></div>
      <h2>{row.title}</h2>
      <div className="opportunity-tags">{[row.term || row.kind, row.workMode, row.location].filter(Boolean).map((tag, i) => <span key={i}>{tag}</span>)}</div>
      <div className="opportunity-preview-footer">
        <span>{row.firstPublishedAt ? addedLabel(row.firstPublishedAt) : ''}</span>
        <span>{row.deadline ? 'Closes ' + dateLabel(row.deadline) : 'No listed deadline'}</span>
      </div>
    </a>)}</div>
    {page?.next && <button type="button" disabled={busy} onClick={() => void more()}>{busy ? 'Loading…' : 'Load more'}</button>}
  </>;
}

function Opening({ id, demo }: { id: string; demo: boolean }) {
  const [row, setRow] = useState<OpportunityDetail>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    if (demo) {
      const sample = sampleOpportunities().find(item => item.id === id);
      if (sample) setRow(opportunityDetail(sample));
      else setError('This sample opening could not be found.');
      return;
    }
    void community<OpportunityDetail>('readOpportunity', { id }).then(result => {
      if (active) setRow(result);
    }, cause => { if (active) setError(procedureError(cause)); });
    return () => { active = false; };
  }, [id, demo, revision]);
  useEffect(() => {
    if (row) document.title = row.title + ' · Placd';
  }, [row]);

  return <>
    {error && <p role="alert">{error} {!demo && <button type="button" onClick={() => { setError(''); setRevision(value => value + 1); }}>Retry</button>}</p>}
    {!row && !error && <p role="status">Loading opening…</p>}
    {row && <div className="opportunity-bento">
      <header className="opportunity-panel opportunity-hero">
        {companyLabel(row)}
        <h1>{row.title}</h1>
        <div className="opportunity-tags">{[row.kind, row.term, row.workMode, row.location].filter(Boolean).map((tag, i) => <span key={i}>{tag}</span>)}</div>
      </header>
      <section className="opportunity-panel opportunity-apply">
        <h2><AppIcon name="calendar" />Apply by</h2><strong>{row.deadline ? dateLabel(row.deadline) : 'Deadline unlisted'}</strong>
        {row.deadline && <p>End of day IST</p>}
        <a className="action-button" href={row.applyUrl} target="_blank" rel="noopener noreferrer"
          onClick={demo ? undefined : () => trackProductEvent('opportunity_apply_click', { opportunity_id: row.id, opportunity_type: row.kind })}>
          {demo ? 'Open sample application' : 'Apply now'} <AppIcon name="arrow" />
        </a>
      </section>
      <section className="opportunity-panel opportunity-about">
        <h2><AppIcon name="briefcase" />About the role</h2><p className="opportunity-description">{row.description || 'See the application for the role description.'}</p>
      </section>
      <section className="opportunity-panel opportunity-eligibility">
        <h2><AppIcon name="check" />Requirements &amp; eligibility</h2>
        <p>{row.graduationYears.length ? 'Graduating batches: ' + row.graduationYears.join(', ') : 'Graduating batches unlisted'}</p>
        {row.requirements?.length ? <ul>{row.requirements.map((item, index) => <li key={index}>{item}</li>)}</ul> : <p>Check the application for detailed requirements.</p>}
      </section>
      <section className="opportunity-panel opportunity-facts">
        <h2><AppIcon name="clock" />Details</h2><dl>
          {row.starts && <div><dt>Starts</dt><dd>{row.starts}</dd></div>}
          {row.duration && <div><dt>Duration</dt><dd>{row.duration}</dd></div>}
          {row.compensation && <div><dt>Compensation</dt><dd>{row.compensation}</dd></div>}
          {row.sourcePostedOn && <div><dt>Original posting date</dt><dd>{dateLabel(row.sourcePostedOn)}</dd></div>}
          {row.firstPublishedAt && <div><dt>Added to Placd</dt><dd>{dateLabel(row.firstPublishedAt)}</dd></div>}
        </dl>
      </section>
    </div>}
  </>;
}

function boardHref(kind: Kind, live: boolean) {
  return '#opportunities/' + (kind === 'Job' ? 'jobs' : 'internships') + (live ? '?live=1' : '');
}

export default function Opportunities({ id: section }: { id?: string }) {
  const id = section === 'internships' || section === 'jobs' ? undefined : section;
  const params = new URLSearchParams(location.hash.split('?')[1]);
  const live = params.get('live') === '1';
  const demo = import.meta.env.DEV && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && !live;
  const kind: Kind = section === 'jobs' || (section !== 'internships' && params.get('kind') === 'Job') ? 'Job' : 'Internship';
  useEffect(() => { document.title = 'Opportunities · placd.xyz'; }, []);

  const navigation = <nav className="nav dashboard-desktop-nav opportunity-kind" aria-label="Opportunities sections">
    {(['Internship', 'Job'] as const).map(type => <a key={type}
      className={'nav-item' + (kind === type ? ' active' : '')}
      aria-current={!id && kind === type ? 'page' : undefined}
      href={boardHref(type, live)}>
      <AppIcon name={type === 'Internship' ? 'book' : 'briefcase'} /><span>{type}s</span>
    </a>)}
  </nav>;
  const backHref = boardHref(kind, live);
  return <PortalShell active="opportunities" sectionNavigation={navigation}
    back={id ? { href: backHref, label: 'All opportunities' } : undefined}>
    <div className="procedure-ui opportunities">
      {id ? <Opening id={id} demo={demo} />
        : <Board key={live ? 'live' : 'preview'} demo={demo} live={live} requestedKind={kind} />}
    </div>
  </PortalShell>;
}
