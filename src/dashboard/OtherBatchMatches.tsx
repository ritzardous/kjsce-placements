import { AppIcon } from '../ui/AppIcon';
import { CompanyIdentity } from './CompanyIdentity';
import { useEffect, useState } from 'react';
import { visibleYears } from '../app/routing';
import { companyMatchScore, matchesSearch } from '../../shared/search';
import { routeHref } from './components';
import { loadDashboard } from './repository';

type Match = { year: number; label: string; href: string; companyKey?: string; detail?: string };

export function OtherBatchMatches({year,query,kind}: {
  year: number;
  query: string;
  kind: 'companies' | 'candidates';
}) {
  return <Lookup key={JSON.stringify([year, query, kind])} year={year} query={query} kind={kind}/>;
}

function Lookup({year,query,kind}: Parameters<typeof OtherBatchMatches>[0]) {
  const [requested,setRequested] = useState(false);
  const [result,setResult] = useState<{matches: Match[]; partial: boolean}>();
  useEffect(() => {
    if (!requested) return;
    let active = true;
    void Promise.allSettled(visibleYears.filter(value=>value!==year).map(async otherYear => {
      const {statistics} = await loadDashboard(otherYear);
      if (kind === 'candidates') {
        const count = new Set(statistics.candidates.filter(candidate =>
          matchesSearch(candidate.name+' '+candidate.roll,query)).map(candidate=>candidate.roll)).size;
        return count ? [{year:otherYear,label:'Class of '+otherYear, detail:count+' matching '+(count===1?'student':'students'),href:routeHref('candidates',otherYear)}] : [];
      }
      return statistics.companies.map(company => ({company,score:companyMatchScore({...company,roles:[]},query)}))
        .filter(row=>row.score>0).sort((a,b)=>b.score-a.score).slice(0,5)
        .map(({company})=>({year:otherYear,label:company.name, companyKey:company.key, detail:'Class of '+otherYear,href:routeHref('company/'+encodeURIComponent(company.key),otherYear)}));
    })).then(results=>{
      if(active)setResult({matches:results.flatMap(row=>row.status==='fulfilled'?row.value:[]),partial:results.some(row=>row.status==='rejected')});
    });
    return ()=>{active=false;};
  },[requested,year,query,kind]);

  function rememberSearch(targetYear:number) {
    if(kind!=='candidates')return;
    try {
      sessionStorage.setItem('candidate-search-text',query);
      sessionStorage.setItem('candidate-search-year',String(targetYear));
    } catch { /* The destination still opens. */ }
  }

  return <aside className="batch-search-panel" aria-label="Search other batches">
    <header className="batch-search-heading">
      <span className="batch-search-icon"><AppIcon name="search" /></span>
      <div><h3>No matches in the Class of {year}</h3>
        <p>{result?.matches.length ? 'Matches in other batches' : 'Check the other published batches for this search.'}</p>
      </div>
      {!requested && <button className="action-button" onClick={()=>setRequested(true)}>Search other batches</button>}
    </header>
    {requested && !result && <p className="batch-search-status" role="status">Checking other batches…</p>}
    {result && <>
      {result.matches.length>0 ? <ul className="batch-search-results">{result.matches.map(match=>
        <li key={match.href}><a href={match.href} onClick={()=>rememberSearch(match.year)}>
          <span>{match.companyKey ? <CompanyIdentity companyKey={match.companyKey} name={match.label} size="small" /> : <strong>{match.label}</strong>}
            <small>{match.detail}</small>
          </span><span className="batch-search-arrow" aria-hidden="true">→</span>
        </a></li>)}</ul>
        : <p className="batch-search-status" role="status">{result.partial?'No matches in the batches that loaded.':'No matches in other batches.'}</p>}
      {result.partial && <button className="action-button" onClick={()=>{setRequested(false);setResult(undefined);}}>Reset search to retry</button>}
    </>}
  </aside>;
}
