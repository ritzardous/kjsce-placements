import { SaveMotion } from '../ui/SaveMotion';
import { useRef, useState } from 'react';
import { companyMatchScore } from '../../shared/search';
import { readCompanyHiring, type CompanyHiring } from '../../shared/company-hiring';
import type { ProcedureCompany } from '../../shared/procedures';
import { useCompanies } from '../procedures/useCompanyDirectory';
import { hiringCompanies } from '../procedures/HiringNow';
import { CompanyIdentity } from '../dashboard/CompanyIdentity';
import { FetchLoader } from '../ui/FetchLoader';
import { adminCall } from './admin-api';
import { invalidateCompanyDirectory, procedureError } from '../procedures/procedures-api';

type Form = { key: string; status: CompanyHiring['status']; expectedVersion: number };
type HiringGroup = 'ongoing' | 'upcoming';
type FeaturedCompany = ReturnType<typeof hiringCompanies>[number];

function resolveGroupOrder(items: FeaturedCompany[], draftKeys: string[] | null) {
  if (!draftKeys) return items;
  const byKey = new Map(items.map(item => [item.key, item]));
  const ordered = draftKeys.map(key => byKey.get(key)).filter((item): item is FeaturedCompany => Boolean(item));
  const seen = new Set(ordered.map(item => item.key));
  for (const item of items) if (!seen.has(item.key)) ordered.push(item);
  return ordered;
}

function moveKey(keys: string[], fromKey: string, toIndex: number) {
  const fromIndex = keys.indexOf(fromKey);
  if (fromIndex < 0 || toIndex < 0 || toIndex >= keys.length || fromIndex === toIndex) return keys;
  const next = [...keys];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function AdminHiring() {
  const { companies, loading, error: directoryError, retry } = useCompanies();
  const [form, setForm] = useState<Form | null>(null), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [message, setMessage] = useState('');
  const [draftOrder, setDraftOrder] = useState<Record<HiringGroup, string[] | null>>({ ongoing: null, upcoming: null });
  const [savingAction, setSavingAction] = useState<'status' | HiringGroup>();
  const [dragging, setDragging] = useState<{ status: HiringGroup; key: string } | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const companySelect = useRef<HTMLSelectElement>(null);
  const matchingCompanies = companies.filter(company => company.key === form?.key || companyMatchScore(company, query) > 0);

  const featured = hiringCompanies(companies);
  const ongoingLive = featured.filter(company => company.hiring.status === 'ongoing');
  const upcomingLive = featured.filter(company => company.hiring.status === 'upcoming');
  const ongoing = resolveGroupOrder(ongoingLive, draftOrder.ongoing);
  const upcoming = resolveGroupOrder(upcomingLive, draftOrder.upcoming);

  function choose(company?: ProcedureCompany) {
    setError(''); setMessage('');
    if (!company) { setForm(null); return; }
    const hiring = readCompanyHiring(company.key, company.hiring);
    setForm({ key: company.key, status: hiring.status, expectedVersion: hiring.version });
  }

  function reorder(status: HiringGroup, items: FeaturedCompany[], fromKey: string, toIndex: number) {
    setError(''); setMessage('');
    const currentKeys = items.map(item => item.key);
    const nextKeys = moveKey(currentKeys, fromKey, toIndex);
    setDraftOrder(previous => ({ ...previous, [status]: nextKeys }));
  }

  async function save() {
    if (!form || busy) return;
    setSavingAction('status'); setBusy(true); setError(''); setMessage('');
    try {
      const result = await adminCall<{hiring:CompanyHiring}>('setCompanyHiring', { companyKey: form.key, status: form.status, year: 2027, expectedVersion: form.expectedVersion });
      setForm({ ...form, expectedVersion: result.hiring.version });
      invalidateCompanyDirectory();
      setMessage('Hiring focus updated. The directory and Home update automatically.');
    } catch (cause) { setError(procedureError(cause)); }
    finally { setBusy(false); }
  }

  async function saveOrder(status: HiringGroup, items: FeaturedCompany[]) {
    if (busy || !items.length) return;
    setSavingAction(status); setBusy(true); setError(''); setMessage('');
    try {
      const order = items.map(company => ({ companyKey: company.key, expectedVersion: company.hiring.version }));
      const result = await adminCall<{ updated: { companyKey: string; hiring: CompanyHiring }[]; auditId: string | null }>(
        'reorderCompanyHiring',
        { year: 2027, status, order },
      );
      setDraftOrder(previous => ({ ...previous, [status]: null }));
      if (form) {
        const match = result.updated.find(item => item.companyKey === form.key);
        if (match) setForm({ ...form, expectedVersion: match.hiring.version });
      }
      invalidateCompanyDirectory();
      setMessage(`${status === 'ongoing' ? 'Ongoing' : 'Upcoming'} priority order saved. The directory and Home update automatically.`);
    } catch (cause) { setError(procedureError(cause)); }
    finally { setBusy(false); }
  }

  function renderPriorityGroup(status: HiringGroup, title: string, description: string, liveItems: FeaturedCompany[], items: FeaturedCompany[]) {
    if (!items.length) return null;
    const liveKeys = liveItems.map(item => item.key);
    const currentKeys = items.map(item => item.key);
    const dirty = liveKeys.length === currentKeys.length && liveKeys.some((key, index) => key !== currentKeys[index]);
    return (
      <section className="admin-hiring-group" aria-label={`${title} priority`}>
        <div className="admin-hiring-group-head">
          <div>
            <h3>{title}</h3>
            <p>{description}</p>
          </div>
          {dirty && (
            <div className="admin-hiring-group-actions">
              <button
                type="button"
                disabled={busy}
                onClick={() => { setDraftOrder(previous => ({ ...previous, [status]: null })); setError(''); setMessage(''); }}
              >
                Reset
              </button>
              <button
                type="button"
                className="action-button"
                disabled={busy}
                aria-busy={busy}
                onClick={() => void saveOrder(status, items)}
              >
                <SaveMotion phase={busy && savingAction === status ? 'saving' : 'idle'} />
                {busy && savingAction === status ? 'Saving…' : 'Save priority order'}
              </button>
            </div>
          )}
        </div>
        <ol className="admin-hiring-priority-list">
          {items.map((company, index) => {
            const isDragging = dragging?.status === status && dragging.key === company.key;
            const isTarget = dragging?.status === status && dragOverKey === company.key && dragging.key !== company.key;
            return (
              <li
                key={company.key}
                className={`admin-hiring-priority-item${isDragging ? ' is-dragging' : ''}${isTarget ? ' is-drop-target' : ''}`}
                draggable={!busy && items.length > 1}
                onDragStart={event => {
                  setDragging({ status, key: company.key });
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', company.key);
                }}
                onDragOver={event => {
                  if (dragging?.status !== status || dragging.key === company.key) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  if (dragOverKey !== company.key) setDragOverKey(company.key);
                }}
                onDragLeave={() => {
                  if (dragOverKey === company.key) setDragOverKey(null);
                }}
                onDrop={event => {
                  if (dragging?.status !== status) return;
                  event.preventDefault();
                  reorder(status, items, dragging.key, index);
                  setDragging(null);
                  setDragOverKey(null);
                }}
                onDragEnd={() => {
                  setDragging(null);
                  setDragOverKey(null);
                }}
              >
                <span className="admin-hiring-rank" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                <span className="admin-hiring-grip" aria-hidden="true" title="Drag to reorder">⋮⋮</span>
                <button
                  type="button"
                  className="admin-hiring-company"
                  disabled={busy}
                  onClick={() => {
                    choose(company);
                    companySelect.current?.focus();
                  }}
                >
                  <CompanyIdentity companyKey={company.key} name={company.name}/>
                  <span>{status === 'ongoing' ? 'Ongoing' : 'Upcoming'}</span>
                </button>
                <div className="admin-hiring-move">
                  <button
                    type="button"
                    disabled={busy || index === 0}
                    aria-label={`Move ${company.name} up`}
                    onClick={() => reorder(status, items, company.key, index - 1)}
                  >
                    Up
                  </button>
                  <button
                    type="button"
                    disabled={busy || index === items.length - 1}
                    aria-label={`Move ${company.name} down`}
                    onClick={() => reorder(status, items, company.key, index + 1)}
                  >
                    Down
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    );
  }

  return <section className="admin-hiring"><h2>What’s next for the Class of 2027?</h2><p>Keep ongoing and upcoming companies in focus. Drag companies or use Up/Down to set their priority order based on known dates. Ongoing companies always stay ahead of upcoming ones.</p>
    {loading && <FetchLoader label="Loading company directory…"/>}
    {directoryError && <p role="alert">{directoryError} <button onClick={retry}>Retry directory</button></p>}
    {!loading && !directoryError && <>
      <form className="admin-hiring-form" onSubmit={event => { event.preventDefault(); void save(); }}>
        <label>Find a company<input type="search" value={query} disabled={busy} onChange={event => setQuery(event.target.value)}/></label>
        <label>Company<select ref={companySelect} aria-label="Company" value={form?.key ?? ''} disabled={busy} onChange={event => choose(companies.find(company => company.key === event.target.value))}><option value="">Choose a company</option>{matchingCompanies.map(company => <option key={company.key} value={company.key}>{company.name}</option>)}</select></label>
        {query.trim() && !matchingCompanies.some(company => companyMatchScore(company, query) > 0) && <p role="status">No companies match your search.</p>}
        {form && <><label>Hiring status<select aria-label="Hiring status" value={form.status} disabled={busy} onChange={event => setForm({ ...form, status: event.target.value as CompanyHiring['status'] })}><option value="ongoing">Ongoing</option><option value="upcoming">Upcoming</option><option value="none">Not featured</option></select></label><button className="action-button" type="submit" disabled={busy} aria-busy={busy}><SaveMotion phase={busy && savingAction === 'status' ? 'saving' : 'idle'} />{busy && savingAction === 'status' ? 'Saving…' : 'Save hiring status'}</button></>}
      </form>
      <div className="admin-hiring-featured">
        {renderPriorityGroup('ongoing', 'Ongoing companies', 'Shown first with active highlight. Drag to prioritize by urgency or drive date.', ongoingLive, ongoing)}
        {renderPriorityGroup('upcoming', 'Upcoming companies', 'Shown after ongoing companies. Drag to arrange by upcoming dates.', upcomingLive, upcoming)}
        {!featured.length && <p>No companies are featured right now.</p>}
      </div>
      {error && <p role="alert"><SaveMotion phase="error" /> {error} {savingAction === 'status' && <button disabled={busy} onClick={() => choose(companies.find(company => company.key === form?.key))}>Reload status</button>}</p>}
      {message && <p role="status"><SaveMotion phase="saved" /> {message}</p>}
    </>}
  </section>;
}
