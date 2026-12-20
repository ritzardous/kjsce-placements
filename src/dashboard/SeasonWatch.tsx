import { useEffect, useState } from 'react';
import { companiesPreviouslySeenInMonth, type Statistics } from '../../shared/statistics';
import { loadDashboard } from './repository';

const indiaTime = { timeZone: 'Asia/Kolkata' };
const monthNumber = new Intl.DateTimeFormat('en-GB', { ...indiaTime, month: '2-digit' });
const monthName = new Intl.DateTimeFormat('en-GB', { ...indiaTime, month: 'long' });

export function SeasonWatch() {
  const [history, setHistory] = useState<Statistics[]>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void Promise.allSettled([2025, 2026].map(year => loadDashboard(year))).then(results => {
      if (active) setHistory(results.flatMap(result => result.status === 'fulfilled' ? [result.value.statistics] : []));
    });
    return () => { active = false; };
  }, [attempt]);

  const now = new Date();
  const companies = companiesPreviouslySeenInMonth(history ?? [], monthNumber.format(now)).slice(0, 4);
  return <aside className="season-watch" aria-label="Companies to watch">
    <h3>Companies to watch in {monthName.format(now)}</h3>
    <p>Based on when results were announced in the previous two batches. Upcoming visits are unconfirmed.</p>
    {companies.length > 0 && <ul>{companies.map(company =>
      <li key={company.key}><span>{company.name}</span><small>{company.years.join(' · ')}</small></li>
    )}</ul>}
    {history === undefined ? <p role="status">Loading past results…</p>
      : !companies.length && history.length > 0 ? <p>No matching results in the available history.</p> : null}
    {history !== undefined && history.length < 2 && <p role="status">
      {history.length ? 'Only one past batch is available.' : 'Past results are unavailable.'}{' '}
      <button type="button" onClick={() => { setHistory(undefined); setAttempt(value => value + 1); }}>Retry</button>
    </p>}
  </aside>;
}
