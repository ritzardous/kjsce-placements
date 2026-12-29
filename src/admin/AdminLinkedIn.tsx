import { AppIcon } from '../ui/AppIcon';
import { SaveMotion } from '../ui/SaveMotion';
import { candidateLinkedInUrl } from '../dashboard/CandidateLinkedIn';
import {useEffect,useMemo,useState} from 'react';
import {companyMatchScore,matchesSearch} from '../../shared/search';
import {loadDashboard} from '../dashboard/repository';
import type {DashboardResponse} from '../../shared/statistics';
import {withTimeout} from '../lib/request-timeout';
import {procedureError} from '../procedures/procedures-api';
import {adminCall} from './admin-api';

type Candidate = {name:string;roll:string;branch:string};
type Mode = 'student'|'company';

export function AdminLinkedIn({onSaved}:{onSaved:()=>void}) {
  const [year,setYear]=useState(2027);
  const [mode,setMode]=useState<Mode>('student');
  const [company,setCompany]=useState<{key:string;name:string}>();
  const [edits,setEdits]=useState<Record<string,string>>({});
  const [query,setQuery]=useState('');
  const [data,setData]=useState<DashboardResponse>();
  const [attempt,setAttempt]=useState(0);
  const [loadError,setLoadError]=useState('');
  const [selection,setSelection]=useState<Candidate>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [published,setPublished]=useState(false);
  const [jobId,setJobId]=useState('');
  const [copyResult,setCopyResult]=useState<{roll:string;copied:boolean}>();
  const searching=query.trim().length>=2;

  useEffect(()=>{
    if(!searching)return;
    let active=true;
    setLoadError('');
    void loadDashboard(year).then(result=>{if(active)setData(result);},()=>{
      if(active)setLoadError('Could not load candidates for this batch.');
    });
    return ()=>{active=false;};
  },[year,attempt,searching]);

  const matches=useMemo(()=>{
    if(!searching||data?.statistics.batch.year!==year)return [];
    const candidates=new Map(data.statistics.candidates.map(candidate=>[candidate.roll,candidate]));
    return [...candidates.values()].filter(candidate=>matchesSearch(candidate.name,query)).slice(0,10);
  },[data,query,searching,year]);

  const companies=useMemo(()=>{
    if(mode!=='company'||!searching||data?.statistics.batch.year!==year)return [];
    return data.statistics.companies.map(row=>({row,score:companyMatchScore({name:row.name,key:row.key},query)}))
      .filter(({score})=>score>0).sort((a,b)=>b.score-a.score).slice(0,10).map(({row})=>row);
  },[data,mode,query,searching,year]);
  const companyCandidates=useMemo(()=>{
    if(!company||data?.statistics.batch.year!==year)return [];
    const rows=data.statistics.candidates.filter(candidate=>candidate.companyKey===company.key);
    return [...new Map(rows.map(candidate=>[candidate.roll,candidate])).values()]
      .sort((a,b)=>a.name.localeCompare(b.name));
  },[data,company,year]);
  const candidates=mode==='company'?companyCandidates:selection?[selection]:[];
  const currentUrl=(roll:string)=>candidateLinkedInUrl(year,roll,data?.metadata.candidate_linkedin) ?? '';
  const changed=candidates.filter(({roll})=>edits[roll]?.trim() && edits[roll].trim()!==currentUrl(roll));

  function resetSelection() {
    setCopyResult(undefined);setCompany(undefined);setSelection(undefined);setEdits({});setMessage('');setError('');setJobId('');setPublished(false);
  }

  async function copyCandidateName(candidate: Candidate) {
    const [first,...rest] = candidate.name.trim().split(/\s+/);
    const name = [first,rest.at(-1)].filter(Boolean).join(' ');
    if (!name) return;
    try {
      await navigator.clipboard.writeText(name);
      setCopyResult({roll:candidate.roll,copied:true});
    } catch {
      setCopyResult({roll:candidate.roll,copied:false});
    }
  }

  async function save() {
    if(!changed.length||busy)return;
    const profiles:{roll:string;url:string}[]=[];
    for(const candidate of changed){
      const url=edits[candidate.roll];
    const match=url.trim().match(/^https:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([A-Za-z0-9-]{1,120})\/?(?:[?#].*)?$/i);
      if(!match){setError('Enter a valid LinkedIn profile URL for '+candidate.name+'.');return;}
      const profile='https://www.linkedin.com/in/'+match[1]+'/';
      if(profile!==currentUrl(candidate.roll))profiles.push({roll:candidate.roll,url:profile});
    }
    if(!profiles.length){setError('These links already match the current profiles.');return;}
    if(profiles.length>250){setError('Save up to 250 changed links at a time.');return;}
    setBusy(true);setError('');setMessage('Checking LinkedIn changes…');setJobId('');setPublished(false);
    try {
      const reason=company?'Update LinkedIn profiles for '+company.name:'Update a reviewed LinkedIn profile';
      const job=await adminCall<{id:string}>('createJob',{
        type:'import',requestId:crypto.randomUUID(),year,reason,
        sourceName:'LinkedIn profile update',importLinkedIn:true,chunkCount:1,
      });
      setJobId(job.id);
      await adminCall('uploadChunk',{id:job.id,index:0,text:JSON.stringify(profiles)});
      await adminCall('validateImport',{id:job.id});
      setMessage('Preparing the updated batch…');
      for(let step=0;step<200;step++){
        const result=await adminCall<{done:boolean}>('runJob',{id:job.id});
        if(result.done){
          setMessage('Publishing and checking the company pages…');
          await adminCall('publish',{id:job.id,reason});
          const live=await withTimeout(loadDashboard(year,{fresh:true}));
          const liveLinks=live.metadata.candidate_linkedin as Record<string,unknown>|undefined;
          if(!profiles.every(({roll,url})=>liveLinks?.[roll]===url)){
            throw Error('The job completed, but the updated profiles are missing from the active batch. Check the publication before retrying.');
          }
          setData(live);
          setPublished(true);
          setEdits({});
          setMessage(profiles.length===1?'LinkedIn profile saved.':profiles.length+' LinkedIn profiles saved.');
          onSaved();
          return;
        }
      }
      throw Error('Preparing the publication took longer than expected. Open the job to resume.');
    }catch(cause){setMessage('');setError(procedureError(cause));}
    finally{setBusy(false);}
  }

  return <form className="announcement-import-form" onSubmit={event=>{event.preventDefault();void save();}}>
    <div className="linkedin-search-controls">
      <label>Graduation year<select value={year} disabled={busy} onChange={event=>{
        setYear(Number(event.target.value));setData(undefined);resetSelection();
      }}>{[2027,2026,2025].map(value=><option key={value}>{value}</option>)}</select></label>
      <label>Find profiles by<select value={mode} disabled={busy} onChange={event=>{
        setMode(event.target.value as Mode);setQuery('');resetSelection();
      }}><option value="student">Student</option><option value="company">Company</option></select></label>
      <label>{mode==='company'?'Search company by name':'Search candidate by name'}<input type="search" value={query} disabled={busy} placeholder="Enter at least 2 letters" onChange={event=>{
        setQuery(event.target.value);resetSelection();
      }}/></label>
    </div>
    {searching&&!selection&&!company&&(loadError ? <div role="alert">{loadError} <button type="button" onClick={()=>setAttempt(value=>value+1)}>Retry</button></div>
      : !data ? <p role="status">Loading published placements…</p>
      : mode==='company' ? companies.length ? <ul className="admin-record-list">{companies.map(row=><li key={row.key}>
        <button type="button" onClick={()=>setCompany(row)}><strong>{row.name}</strong><span>Class of {year}</span></button>
      </li>)}</ul> : <p role="status">No matching companies in the Class of {year}.</p>
      : matches.length ? <ul className="admin-record-list">{matches.map(candidate=><li key={candidate.roll}>
        <button type="button" onClick={()=>setSelection(candidate)}><strong>{candidate.name}</strong><span>{candidate.branch} · {candidate.roll}</span></button>
      </li>)}</ul> : <p role="status">No matching candidates in the Class of {year}.</p>)}
    {(selection||company)&&<>
      <div><strong>{company?.name??'Selected candidate'}</strong> · Class of {year}
        {company&&<p>{candidates.length} candidates. Fill in missing links or edit existing ones. Only changed links are saved.</p>}
      </div>
      <div className="linkedin-profile-fields">{candidates.map(candidate=><div className="linkedin-profile-row" key={candidate.roll}>
        <div className="linkedin-profile-name">
          <div>
            <strong>{candidate.name}</strong>
            {company&&<span>{' · '+candidate.branch+' · '+candidate.roll}</span>}
          </div>
          <button type="button" className="linkedin-copy-name" title="Copy name for LinkedIn search"
            aria-label={'Copy name for '+candidate.name} onClick={()=>void copyCandidateName(candidate)}>
            {copyResult?.roll===candidate.roll&&copyResult.copied
              ? <AppIcon name="check"/>
              : <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <rect x="8" y="8" width="12" height="12" rx="2"/>
                <path d="M16 4H6a2 2 0 0 0-2 2v10"/>
              </svg>}
          </button>
        </div>
        <input aria-label={company?'LinkedIn profile for '+candidate.name+' ('+candidate.roll+')':'LinkedIn profile URL'} type="url" value={edits[candidate.roll]??currentUrl(candidate.roll)}
          disabled={busy} onChange={event=>{const value=event.target.value;setEdits(previous=>({...previous,[candidate.roll]:value}));setMessage('');setError('');}}
          placeholder="https://www.linkedin.com/in/…"/>
      </div>)}</div>
      <div role="status" className="procedure-note">{copyResult&&(copyResult.copied?'Name copied for LinkedIn search.':'Clipboard unavailable. Select the name to copy it manually.')}</div>
      <button className="action-button" disabled={busy||!changed.length}><SaveMotion phase={busy ? 'saving' : 'idle'} /> {busy?'Saving…':company?'Save LinkedIn changes':'Save LinkedIn profile'}</button>
    </>}
    {message&&<p role="status">{published && <><SaveMotion phase="saved" /> </>}{message} {published&&company&&<a href={'#'+year+'/company/'+encodeURIComponent(company.key)}>View company page →</a>}</p>}
    {error&&<p role="alert">{jobId && <><SaveMotion phase="error" /> </>}{error} {jobId&&<a href={'#admin/operations?job='+jobId}>View job →</a>}</p>}
  </form>;
}
