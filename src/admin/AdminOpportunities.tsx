import { useState } from 'react';
import { opportunityDraftSchema, deadlinePassed, recheckOpportunity, type Opportunity, type OpportunityDraft } from '../../shared/opportunities';
import { adminCall, QueryState, useAdminQuery } from './admin-api';
import { procedureError } from '../procedures/procedures-api';
import { ConfirmAction } from '../procedures/ProcedureUX';
import type { OpportunityPage } from '../opportunities/Opportunities';
import '../styles/opportunities.css';

const template = {
  company: '',
  title: '',
  kind: 'Internship',
  graduationYears: [],
  description: '',
  sourceUrl: '',
  applyUrl: '',
};

export function AdminOpportunities() {
  const [cursor, setCursor] = useState<NonNullable<OpportunityPage['next']>>();
  const query = useAdminQuery<OpportunityPage<Opportunity>>('listOpportunities', cursor ? { cursor } : {});
  const [text, setText] = useState('');
  const [jsonMode, setJsonMode] = useState(false);
  const [editing, setEditing] = useState<Opportunity>();
  const [draftId, setDraftId] = useState(() => crypto.randomUUID());
  const [preview, setPreview] = useState<OpportunityDraft>();
  const [mode, setMode] = useState<'all' | 'recheck'>('all');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  function loadDraft(row?: Opportunity) {
    setEditing(row);
    setJsonMode(false);
    setDraftId(crypto.randomUUID());
    setPreview(undefined);
    setError('');
    if (!row) { setText(JSON.stringify(template, null, 2)); return; }
    const { id, state, version, updatedAt, firstPublishedAt, ...values } = row;
    setText(JSON.stringify(values, null, 2));
  }

  function draftFields(): Record<string, unknown> {
    try {
      const value: unknown = JSON.parse(text);
      if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
    } catch { /* Invalid JSON is reported by Validate and preview. */ }
    return {};
  }

  function updateField(key: string, value: string | string[] | number[]) {
    const fields = draftFields();
    if (value === '') delete fields[key];
    else fields[key] = value;
    if (key === 'kind' && value === 'Job') delete fields.term;
    setText(JSON.stringify(fields, null, 2));
    setPreview(undefined);
  }

  function validate() {
    setError('');
    setPreview(undefined);
    let parsed: unknown;
    try { parsed = JSON.parse(text); }
    catch { setError('Enter valid JSON before previewing the listing.'); return; }
    const result = opportunityDraftSchema.safeParse(parsed);
    if (!result.success) {
      setError(result.error.issues.map(issue => [issue.path.join('.'), issue.message].filter(Boolean).join(' — ')).join(' · '));
      return;
    }
    setPreview(result.data);
  }

  async function change(payload: Record<string, unknown>, message: string) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await adminCall('changeOpportunity', payload);
      if (payload.operation === 'create' || payload.operation === 'edit') {
        setEditing(undefined);
        setPreview(undefined);
        setText('');
      }
      if (cursor) setCursor(undefined);
      else query.refresh();
      setStatus(message);
    } catch (cause) { setError(procedureError(cause)); }
    finally { setBusy(false); }
  }

  const fields = draftFields();
  const field = (key: string) => typeof fields[key] === 'string' ? fields[key] as string : '';
  const yearsField = Array.isArray(fields.graduationYears) ? fields.graduationYears.join(', ') : '';
  const requirementsField = Array.isArray(fields.requirements) ? fields.requirements.join('\n') : '';
  const rows = query.data?.rows ?? [];
  const duplicate = preview && rows.find(row => row.id !== editing?.id &&
    (row.applyUrl === preview.applyUrl || row.company.toLowerCase() === preview.company.toLowerCase() &&
      row.title.toLowerCase() === preview.title.toLowerCase()));
  return <section className="opportunity-editor">
    <p>Curate internships and jobs from external sources. Students apply on the linked site.</p>
    <div className="procedure-actions">
      <button type="button" disabled={busy} onClick={() => loadDraft()}>New opportunity</button>
      <button type="button" aria-pressed={mode === 'all'} onClick={() => { setMode('all'); setCursor(undefined); }}>All listings</button>
      <button type="button" aria-pressed={mode === 'recheck'} onClick={() => { setMode('recheck'); setCursor(undefined); }}>Needs recheck</button>
    </div>
    {text && <section className="procedure-card">
      <h2>{editing ? 'Edit listing' : 'New listing'}</h2>
      <div className="procedure-actions" role="group" aria-label="Listing editor mode">
        <button type="button" aria-pressed={!jsonMode} onClick={() => setJsonMode(false)}>Structured fields</button>
        <button type="button" aria-pressed={jsonMode} onClick={() => setJsonMode(true)}>Paste JSON</button>
      </div>
      {jsonMode ? <label>Listing JSON<textarea value={text} disabled={busy} onChange={event => { setText(event.target.value); setPreview(undefined); }} /></label>
        : <div className="opportunity-fields">
          {([
            ['company', 'Company', 'text'], ['title', 'Role title', 'text'], ['logoKey', 'Bundled logo key', 'text'],
            ['location', 'Location', 'text'], ['duration', 'Duration', 'text'], ['starts', 'Start window', 'text'],
            ['compensation', 'Compensation', 'text'], ['sourcePostedOn', 'Original posting date', 'date'], ['deadline', 'Application deadline (IST)', 'date'],
            ['sourceUrl', 'Source URL (admin only)', 'url'], ['applyUrl', 'External application URL', 'url'],
          ] as const).map(([key, label, type]) => <label key={key}>{label}<input type={type} value={field(key)} disabled={busy} onChange={event => updateField(key, event.target.value)} /></label>)}
          <label>Opportunity type<select value={field('kind')} disabled={busy} onChange={event => updateField('kind', event.target.value)}><option>Internship</option><option>Job</option></select></label>
          {field('kind') !== 'Job' && <label>Internship term<select value={field('term')} disabled={busy} onChange={event => updateField('term', event.target.value)}><option value="">Unlisted</option><option>Summer</option><option>Semester-long</option><option>Other</option></select></label>}
          <label>Work mode<select value={field('workMode')} disabled={busy} onChange={event => updateField('workMode', event.target.value)}><option value="">Unlisted</option><option>On-site</option><option>Hybrid</option><option>Remote</option></select></label>
          <label>Graduating batches (comma-separated)<input key={draftId} defaultValue={yearsField} disabled={busy}
            onBlur={event => updateField('graduationYears', event.target.value.split(',').map(value => value.trim()).filter(Boolean).map(Number))} /></label>
          <label className="opportunity-fields-wide">Role description<textarea value={field('description')} disabled={busy} onChange={event => updateField('description', event.target.value)} /></label>
          <label className="opportunity-fields-wide">Requirements (one per line)<textarea key={draftId} defaultValue={requirementsField} disabled={busy}
            onBlur={event => updateField('requirements', event.target.value.split('\n').map(line => line.trim()).filter(Boolean))} /></label>
        </div>}
      <div className="procedure-actions"><button type="button" disabled={busy} onClick={validate}>Validate and preview</button><button type="button" disabled={busy} onClick={() => { setText(''); setEditing(undefined); setPreview(undefined); }}>Cancel</button></div>
      {preview && <div>
        <h3>{preview.title} · {preview.company}</h3><p>{preview.description}</p>
        {Boolean(preview.requirements?.length) && <ul>{preview.requirements?.map((item, index) => <li key={index}>{item}</li>)}</ul>}
        <p>{preview.kind}{preview.term && ' · ' + preview.term} · {preview.deadline ? 'Apply by ' + preview.deadline : 'Deadline unlisted'}</p>
        <p><a href={preview.applyUrl} target="_blank" rel="noopener noreferrer">Check application link ↗</a> · <a href={preview.sourceUrl} target="_blank" rel="noopener noreferrer">Check source ↗</a></p>
        {duplicate && <p role="status">Possible duplicate · {duplicate.title} at {duplicate.company}</p>}
        <button type="button" className="action-button" disabled={busy} onClick={() => void change(
          editing ? { operation: 'edit', id: editing.id, version: editing.version, draft: preview }
            : { operation: 'create', id: draftId, draft: preview },
          editing ? 'Listing updated.' : 'Draft saved. Publish it when ready.',
        )}>{editing ? 'Save changes' : 'Save draft'}</button>
      </div>}
    </section>}
    {error && <p role="alert">{error}</p>}{status && <p role="status">{status}</p>}
    <QueryState state={query}>
      <div className="opportunity-grid">{rows.filter(row => mode === 'all' || recheckOpportunity(row)).map(row => {
        const expired = deadlinePassed(row.deadline);
        const identity = { id: row.id, version: row.version };
        return <article className="procedure-card" key={row.id}>
          <h3>{row.title}</h3><p>{row.company} · {row.kind} · {row.state === 'published' && expired ? 'Deadline passed' : row.state}</p>
          <p>{row.deadline ? 'Apply by ' + row.deadline : 'Deadline unlisted'}</p>
          <div className="procedure-actions">
            <button type="button" disabled={busy} onClick={() => loadDraft(row)}>Edit</button>
            {row.state !== 'published' && <button type="button" disabled={busy || expired} onClick={() => void change({ ...identity, operation: 'publish' }, 'Listing published.')}>{row.state === 'archived' ? 'Restore' : 'Publish'}</button>}
            {row.state === 'published' && <button type="button" disabled={busy} onClick={() => void change({ ...identity, operation: 'archive' }, 'Listing archived.')}>Archive</button>}
            {recheckOpportunity(row) && !expired && <button type="button" disabled={busy} onClick={() => void change({ ...identity, operation: 'recheck' }, 'Listing marked as checked.')}>Mark checked</button>}
            {row.state === 'draft' && <ConfirmAction label="Delete draft" title="Delete this draft?" description="The unpublished listing will be permanently removed." confirmLabel="Delete draft" disabled={busy} onConfirm={() => void change({ ...identity, operation: 'delete' }, 'Draft deleted.')} />}
          </div>
        </article>;
      })}</div>
      {rows.filter(row => mode === 'all' || recheckOpportunity(row)).length === 0 && <p>No matching listings on this page.</p>}
      <div className="procedure-actions">
        {cursor && <button type="button" onClick={() => setCursor(undefined)}>First page</button>}
        {query.data?.next && <button type="button" onClick={() => setCursor(query.data?.next ?? undefined)}>Next page</button>}
      </div>
    </QueryState>
  </section>;
}
