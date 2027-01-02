import { useEffect, useRef, useState } from 'react';
import { deadlinePassed, internshipTags, type OpportunityDetail, type OpportunityPreview } from '../../shared/opportunities';
import { community } from '../community/community-api';
import { procedureError } from '../procedures/procedures-api';
import { PortalShell } from '../app/Portal';
import { CompanyLogo } from '../dashboard/CompanyIdentity';
import { AppIcon } from '../ui/AppIcon';
import { trackProductEvent } from '../lib/analytics';
import { useAuth } from '../lib/auth';
import { OpportunityContent } from './OpportunityContent';
import '../styles/opportunities.css';

export type OpportunityPage<T = OpportunityPreview> = { rows: T[]; next: { id: string; date: number } | null };
type Kind = OpportunityPreview['kind'];

let latestFeed: { uid: string; page: OpportunityPage; fetchedAt: number } | undefined;

function useOpportunityFeed() {
  const { user } = useAuth();
  const uid = user?.uid;
  const [result, setResult] = useState<{ uid: string; page: OpportunityPage }>();
  const cached = uid && latestFeed?.uid === uid && Date.now() - latestFeed.fetchedAt < 30_000 ? latestFeed.page : undefined;
  const page = result?.uid === uid ? result?.page ?? cached : cached;
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!uid) return;
    if (latestFeed?.uid === uid && Date.now() - latestFeed.fetchedAt < 30_000 && !revision) {
      setResult(latestFeed);
      return;
    }
    let active = true;
    void community<OpportunityPage>('listOpportunities').then(next => {
      if (active) {
        latestFeed = { uid, page: next, fetchedAt: Date.now() };
        setResult(latestFeed);
      }
    }, cause => { if (active) setError(procedureError(cause)); });
    return () => { active = false; };
  }, [revision, uid]);

  async function more() {
    if (!uid || !page?.next || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await community<OpportunityPage>('listOpportunities', { cursor: page.next });
      const seen = new Set(page.rows.map(row => row.id));
      setResult({ uid, page: { ...result, rows: [...page.rows, ...result.rows.filter(row => !seen.has(row.id))] } });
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
const opportunityDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
function dateLabel(value: string | number) {
  return opportunityDate.format(new Date(value));
}

function OpportunitySkeleton({ label, detail = false }: { label: string; detail?: boolean }) {
  const panels = detail ? ['hero', 'apply', 'facts', 'about', 'eligibility'] : ['first', 'second', 'third'];
  return <div role="status" className="skeleton-loader">
    <span className="sr-only">{label}</span>
    <div className={(detail ? 'opportunity-bento' : 'opportunity-grid') + ' opportunity-loading'} aria-hidden="true">
      {panels.map(panel => <div key={panel} className={detail ? 'opportunity-panel opportunity-' + panel : 'opportunity-preview'}>
        {(!detail || panel === 'hero') && <span className="skeleton-bar skeleton-tile" />}
        <span className="skeleton-bar skeleton-heading" />
        <span className="skeleton-bar skeleton-medium" />
        <span className="skeleton-bar skeleton-short" />
      </div>)}
    </div>
  </div>;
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
      {latest?.firstPublishedAt && <small>{addedLabel(latest.firstPublishedAt)} on Placd · {latest.title} at {latest.company}</small>}
    </div><span className="portal-link">Browse opportunities <AppIcon name="arrow" /></span>
  </a>;
}

function Board({ kind }: { kind: Kind }) {
  const { page, error, busy, more, retry } = useOpportunityFeed();
  const emptyFilters = { year: '', term: '', mode: '', soon: false };
  const [filters, setFilters] = useState(emptyFilters);
  const [draft, setDraft] = useState(emptyFilters);
  const dialog = useRef<HTMLDialogElement>(null);
  const { year, term, mode, soon } = filters;
  const filterCount = [year, kind === 'Internship' && term, mode, soon].filter(Boolean).length;
  const rows = page?.rows.filter(row => !deadlinePassed(row.deadline)) ?? [];
  const visible = rows.filter(row => {
    if (row.kind !== kind) return false;
    const tags = internshipTags(row);
    return (!year || tags.recommendation === year) &&
      (!term || tags.term === term) && (!mode || row.workMode === mode) &&
      (!soon || Boolean(row.deadline && deadlinePassed(row.deadline, Date.now() + 7 * 86400000)));
  });
  function detailHref(row: OpportunityPreview) {
    const query = new URLSearchParams({ kind });
    return '#opportunities/' + encodeURIComponent(row.id) + '?' + query;
  }

  function filterFields(value: typeof filters, update: typeof setFilters) {
    return <>
      {kind === 'Internship' && <>
        <label>Recommended for<select value={value.year} onChange={event => update({ ...value, year: event.target.value })}><option value="">Any student year</option><option>First or second year</option><option>Third year</option><option>Final year</option></select></label>
        <label>Internship term<select value={value.term} onChange={event => update({ ...value, term: event.target.value })}><option value="">Any term</option><option>Summer</option><option>Winter</option><option>Semester-long</option><option>Other</option></select></label>
      </>}
      <label>Work mode<select value={value.mode} onChange={event => update({ ...value, mode: event.target.value })}><option value="">Any mode</option><option>On-site</option><option>Hybrid</option><option>Remote</option></select></label>
      <button type="button" className="opportunity-closing-filter" aria-pressed={value.soon} onClick={() => update({ ...value, soon: !value.soon })}><AppIcon name="clock" /> Closing within a week</button>
    </>;
  }

  return <>
    <header className="workspace-page-header"><div><h1>{kind === 'Job' ? 'Jobs' : 'Internships'}</h1></div></header>
    <div className="opportunity-toolbar" data-kind={kind}>
      <div className="opportunity-filter-header">
        <button className="procedure-extra-filters" type="button" aria-haspopup="dialog"
          onClick={() => { setDraft(filters); dialog.current?.showModal(); }}><AppIcon name="filter" />Filters{filterCount ? ` (${filterCount})` : ''}</button>
        {filterCount > 0 && <button type="button" className="opportunity-clear-filters" aria-label="Clear filters"
          onClick={() => setFilters(emptyFilters)}><AppIcon name="refresh" /></button>}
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
        <div className="procedure-actions opportunity-sheet-actions">
          <button type="button" className="opportunity-sheet-reset" onClick={() => setDraft(emptyFilters)}><AppIcon name="refresh" /> Reset filters</button>
          <button type="button" onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="button" className="action-button" onClick={() => { setFilters(draft); dialog.current?.close(); }}>Apply filters</button>
        </div>
      </dialog>
    </div>
    {!page && !error && <OpportunitySkeleton label={kind === 'Job' ? 'Loading jobs' : 'Loading internships'} />}
    {error && <p role="alert">{error} <button type="button" onClick={() => page ? void more() : retry()}>Retry</button></p>}
    {page && !visible.length && <p>{page.next ? 'No matches on the listings loaded so far.' : 'No open listings match these filters.'}</p>}
    {visible.length > 0 && <div className="opportunity-grid">{visible.map(row => <a className="opportunity-preview" href={detailHref(row)} key={row.id}>
      <div className="opportunity-preview-top">{companyLabel(row)}<AppIcon name="arrow" /></div>
      <h2>{row.title}</h2>
      {row.kind === 'Job' && (row.workMode || row.location) && <div className="opportunity-tags">
        {[row.workMode, row.location].filter(Boolean).map((tag, i) => <span key={i}>{tag}</span>)}
      </div>}
      {row.kind === 'Job' && row.compensation && <p className="opportunity-pay"><strong>Pay</strong> {row.compensation}</p>}
      <div className="opportunity-preview-footer">
        {row.firstPublishedAt != null && <time dateTime={new Date(row.firstPublishedAt).toISOString()} title={dateLabel(row.firstPublishedAt)}>{addedLabel(row.firstPublishedAt)} on Placd</time>}
        <span>{row.deadline ? 'Closes ' + dateLabel(row.deadline) : 'No listed deadline'}</span>
      </div>
    </a>)}</div>}
    {page?.next && <button type="button" className="opportunity-load-more" disabled={busy} onClick={() => void more()}>{busy ? 'Loading…' : 'Load more'}</button>}
  </>;
}

function Opening({ id, kind }: { id: string; kind: Kind }) {
  const [row, setRow] = useState<OpportunityDetail>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    void community<OpportunityDetail>('readOpportunity', { id }).then(result => {
      if (active) setRow(result);
    }, cause => { if (active) setError(procedureError(cause)); });
    return () => { active = false; };
  }, [id, revision]);
  useEffect(() => {
    if (row) document.title = row.title + ' · Placd';
  }, [row]);

  const tags = row && internshipTags(row);
  return <>
    {error && <p role="alert">{error} <button type="button" onClick={() => { setError(''); setRevision(value => value + 1); }}>Retry</button></p>}
    {!row && !error && <OpportunitySkeleton label={kind === 'Job' ? 'Loading job details' : 'Loading internship details'} detail />}
    {row && <article className="opportunity-bento">
      <header className="opportunity-panel opportunity-hero">
        {companyLabel(row)}
        <h1>{row.title}</h1>
        <div className="opportunity-tags">
          {tags?.recommendation && <span className="opportunity-recommendation">Recommended for {tags.recommendation.toLowerCase()}</span>}
          {[row.kind, tags?.term === 'Other' ? 'Other term' : tags?.term, tags?.unpaid && 'Unpaid', row.location].filter(Boolean).map((tag, i) => <span key={i}>{tag}</span>)}
        </div>
      </header>
      <section className="opportunity-panel opportunity-apply">
        <div>
          <h2><AppIcon name="calendar" />Apply by</h2>
          <strong>{row.deadline ? dateLabel(row.deadline) : 'Not specified'}</strong>
          <p>{row.deadline ? 'End of day IST' : 'Check the application for updates'}</p>
        </div>
        <a className="action-button" href={row.applyUrl} target="_blank" rel="noopener noreferrer"
          onClick={() => trackProductEvent('opportunity_apply_click', { opportunity_id: row.id, opportunity_type: row.kind })}>
          Apply now <AppIcon name="arrow" />
        </a>
      </section>
      <section className="opportunity-panel opportunity-facts">
        <h2><AppIcon name="clock" />Details</h2>
        <dl>
          <div><dt>{row.kind === 'Internship' ? 'Stipend' : 'Compensation'}</dt><dd>{row.compensation || 'Not disclosed'}</dd></div>
          {(row.kind === 'Internship' || row.duration) && <div><dt>Duration</dt><dd>{row.duration || 'Not specified'}</dd></div>}
          <div><dt>Work mode</dt><dd>{row.workMode || 'Not specified'}</dd></div>
          {row.starts && <div><dt>Starts</dt><dd>{row.starts}</dd></div>}
          {row.firstPublishedAt != null && <div><dt>Posted on Placd</dt><dd>{dateLabel(row.firstPublishedAt)}</dd></div>}
          {row.sourcePostedOn && <div><dt>Originally posted</dt><dd>{dateLabel(row.sourcePostedOn)}</dd></div>}
        </dl>
      </section>
      <OpportunityContent {...row} />
    </article>}
  </>;
}

function boardHref(kind: Kind) {
  return '#opportunities/' + (kind === 'Job' ? 'jobs' : 'internships');
}

export default function Opportunities({ id: section }: { id?: string }) {
  const id = section === 'internships' || section === 'jobs' ? undefined : section;
  const params = new URLSearchParams(location.hash.split('?')[1]);
  const kind: Kind = section === 'jobs' || (section !== 'internships' && params.get('kind') === 'Job') ? 'Job' : 'Internship';
  useEffect(() => { document.title = 'Opportunities · placd.xyz'; }, []);

  const navigation = <nav className="nav dashboard-desktop-nav opportunity-kind" aria-label="Opportunities sections">
    {(['Internship', 'Job'] as const).map(type => <a key={type}
      className={'nav-item' + (kind === type ? ' active' : '')}
      aria-current={!id && kind === type ? 'page' : undefined}
      href={boardHref(type)}>
      <AppIcon name={type === 'Internship' ? 'book' : 'briefcase'} /><span>{type}s</span>
    </a>)}
  </nav>;
  const backHref = boardHref(kind);
  return <PortalShell active="opportunities" sectionNavigation={navigation}
    back={id ? { href: backHref, label: 'All opportunities' } : undefined}>
    <div className="procedure-ui opportunities">
      {id ? <Opening key={id} id={id} kind={kind} />
        : <Board key={kind} kind={kind} />}
    </div>
  </PortalShell>;
}
