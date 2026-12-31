import { useEffect, useState } from 'react';
import { deadlinePassed, type Opportunity } from '../../shared/opportunities';
import { community } from '../community/community-api';
import { procedureError } from '../procedures/procedures-api';
import { PortalShell } from '../app/Portal';
import { CompanyLogo } from '../dashboard/CompanyIdentity';
import { AppIcon } from '../ui/AppIcon';
import { trackProductEvent } from '../lib/analytics';
import '../styles/opportunities.css';

export type OpportunityPage = { rows: Opportunity[]; next: { id: string; date: number } | null };

function useOpportunityFeed() {
  const [page, setPage] = useState<OpportunityPage>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void community<OpportunityPage>('listOpportunities').then(next => {
      if (active) setPage(next);
    }, cause => { if (active) setError(procedureError(cause)); });
    return () => { active = false; };
  }, [revision]);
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

export function HomeOpportunityCard() {
  const { page } = useOpportunityFeed();
  const latest = page?.rows.find(row => row.firstPublishedAt && !deadlinePassed(row.deadline));
  return <a className="home-card opportunities-home" href="#opportunities">
    <div><h2>Opportunities</h2><p>Internships and jobs curated by Placd.</p>
      {latest?.firstPublishedAt && <small>{addedLabel(latest.firstPublishedAt)} · {latest.title} at {latest.company}</small>}
    </div><span className="portal-link">Browse opportunities <AppIcon name="arrow" /></span>
  </a>;
}

export default function Opportunities() {
  const { page, error, busy, more, retry } = useOpportunityFeed();
  const [kind, setKind] = useState<'Internship' | 'Job'>('Internship');
  const [year, setYear] = useState('');
  const [term, setTerm] = useState('');
  const [mode, setMode] = useState('');
  const [soon, setSoon] = useState(false);
  const rows = page?.rows.filter(row => !deadlinePassed(row.deadline)) ?? [];
  const years = [...new Set(rows.flatMap(row => row.graduationYears))].sort((a,b) => a-b);
  const visible = rows.filter(row => row.kind === kind &&
    (!year || !row.graduationYears.length || row.graduationYears.includes(Number(year))) &&
    (!term || kind === 'Job' || row.term === term) && (!mode || row.workMode === mode) &&
    (!soon || Boolean(row.deadline && deadlinePassed(row.deadline, Date.now() + 7 * 86400000))));
  useEffect(() => { document.title = 'Opportunities · placd.xyz'; }, []);

  return <PortalShell active="opportunities"><div className="procedure-ui opportunities">
    <header className="workspace-page-header"><div><h1>Opportunities</h1><p>Placd-curated internships and jobs. Apply directly through the linked application page.</p></div></header>
    <div className="procedure-actions" role="group" aria-label="Opportunity type">
      {(['Internship', 'Job'] as const).map(type => <button key={type} type="button" aria-pressed={kind === type} onClick={() => setKind(type)}>{type}s</button>)}
    </div>
    <div className="workspace-toolbar">
      <label>Graduating batch<select value={year} onChange={event => setYear(event.target.value)}><option value="">Any batch</option>{years.map(value => <option key={value}>{value}</option>)}</select></label>
      {kind === 'Internship' && <label>Internship term<select value={term} onChange={event => setTerm(event.target.value)}><option value="">Any term</option><option>Summer</option><option>Semester-long</option><option>Other</option></select></label>}
      <label>Work mode<select value={mode} onChange={event => setMode(event.target.value)}><option value="">Any mode</option><option>On-site</option><option>Hybrid</option><option>Remote</option></select></label>
    </div>
    <button type="button" aria-pressed={soon} onClick={() => setSoon(value => !value)}>Closing within a week</button>
    {!page && !error && <p role="status">Loading opportunities…</p>}
    {error && <p role="alert">{error} <button type="button" onClick={() => page ? void more() : retry()}>Retry</button></p>}
    {page && !visible.length && <p>{page.next ? 'No matches on the listings loaded so far.' : 'No open listings match these filters.'}</p>}
    <div className="opportunity-grid">{visible.map(row => <article className="procedure-card opportunity-card" key={row.id}>
      <div className="opportunity-company"><CompanyLogo companyKey={row.logoKey || row.company.toLowerCase().replace(/[^a-z0-9]+/g, '-')} name={row.company} /><span>{row.company}</span></div>
      <h2>{row.title}</h2>
      <p>{[row.term, row.location, row.workMode, row.duration].filter(Boolean).join(' · ')}</p>
      <p className="opportunity-description">{row.description}</p>
      <dl>
        <div><dt>Eligibility</dt><dd>{row.graduationYears.length ? 'Class of ' + row.graduationYears.join(', ') : 'Check application criteria'}</dd></div>
        <div><dt>Apply by</dt><dd>{row.deadline ? dateLabel(row.deadline) + ' · IST' : 'Deadline unlisted'}</dd></div>
        {row.starts && <div><dt>Starts</dt><dd>{row.starts}</dd></div>}
        {row.compensation && <div><dt>Compensation</dt><dd>{row.compensation}</dd></div>}
        {row.sourcePostedOn && <div><dt>Source date</dt><dd>{dateLabel(row.sourcePostedOn)}</dd></div>}
        {row.firstPublishedAt && <div><dt>{addedLabel(row.firstPublishedAt)}</dt><dd>{dateLabel(row.firstPublishedAt)}</dd></div>}
      </dl>
      <div className="procedure-actions">
        <a className="action-button" href={row.applyUrl} target="_blank" rel="noopener noreferrer" onClick={() =>
          trackProductEvent('opportunity_apply_click', { opportunity_id: row.id, opportunity_type: row.kind })}>Apply externally ↗</a>
        <a href={row.sourceUrl} target="_blank" rel="noopener noreferrer">View source ↗</a>
      </div>
    </article>)}</div>
    {page?.next && <button type="button" disabled={busy} onClick={() => void more()}>{busy ? 'Loading…' : 'Load more'}</button>}
  </div></PortalShell>;
}
