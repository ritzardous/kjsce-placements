import { useState } from 'react';
import {useAdminQuery,QueryState,adminDate,type AdminJob} from './admin-api';
import {JobList,JobPanel} from './AdminJobs';
import {useAuth} from '../lib/auth';
import {useSessionState} from '../app/use-session-state';
type AuditRow={id:string;source:string;createdAt:number;actorUid:string;action:string;target:string;reason:string;status:string;summary:Record<string,unknown>};
type AuditCursor={admin:{time:number;id:string}|null;moderation:{time:number;id:string}|null};
export function AdminOperations({jobId,auditId}:{jobId?:string;auditId?:string}) {
 const {user}=useAuth();
 const [selected,setSelected]=useState<'jobs'|'audit'|'errors'>(()=>location.hash.includes('?view=audit')?'audit':'jobs');
 const view=auditId?'audit':jobId?'jobs':location.hash.includes('?view=audit')?'audit':selected;
 const [cursor,setCursor]=useSessionState<{time:number;id:string}|null>(`admin-jobs:${user?.uid||'anon'}`,null);
 const state=useAdminQuery<{jobs:AdminJob[];cursor:{time:number;id:string}|null;errors:{id:string;action:string;code:string;createdAt:number;message:string}[];telemetry:string;checkedAt:number}>('operations',cursor?{cursor}:{},view!=='audit'&&!jobId);
 return <section>
  <nav aria-label="Operations views" className="admin-operations-tabs">
   {([['jobs','Jobs'],['audit','Audit trail'],['errors','Request errors']] as const).map(([key,label])=>
    <button key={key} type="button" aria-pressed={view===key} onClick={()=>{
      setSelected(key);
      if(jobId||auditId||location.hash.includes('?view=audit'))location.hash='#admin/operations';
    }}>{label}</button>)}
  </nav>
  {jobId ? <><a href="#admin/operations">← All jobs</a><JobPanel key={jobId} id={jobId}/></>
   : view==='audit' ? <AdminAudit key={auditId||'history'} auditId={auditId}/>
   : <section className="procedure-card">
    <div className="procedure-heading"><h2>{view==='jobs'?'Recent jobs':'Recent request errors'}</h2><button type="button" onClick={state.refresh}>Refresh</button></div>
    <QueryState state={state}>{state.data && (view==='jobs' ? <>
      {state.data.jobs.length?<JobList jobs={state.data.jobs}/>:<p>No administrative jobs yet.</p>}
      <div className="procedure-actions">{cursor&&<button type="button" onClick={()=>setCursor(null)}>Latest jobs</button>}{state.data.cursor&&<button type="button" onClick={()=>setCursor(state.data!.cursor!)}>Older jobs</button>}</div>
    </> : <>
      <p className="procedure-note">{state.data.telemetry}</p>
      {state.data.errors.length ? <ul className="admin-findings">{state.data.errors.map(error=>
        <li key={error.id}><strong>{error.action} · {error.code}</strong><p>{error.message}</p><small>{adminDate(error.createdAt)}</small></li>)}</ul> : <p>No recorded request errors.</p>}
    </>)}</QueryState>
    {state.error&&cursor&&<button type="button" onClick={()=>setCursor(null)}>Latest jobs</button>}
   </section>}
 </section>;
}
function AdminAudit({auditId}:{auditId?:string}){
 const {user}=useAuth();
 const [filters,setFilters]=useSessionState<{kind:string;cursor:AuditCursor|null;query:string}>(`admin-audit:${user?.uid||'anon'}`,{kind:'all',cursor:null,query:''});
 const {kind,query,cursor}=filters,activeCursor=auditId?null:cursor;
 const state=useAdminQuery<{rows:AuditRow[];cursor:AuditCursor|null;scanned:number}>('audit',{kind,...(activeCursor||{}),...(auditId?{record:auditId}:{})});
 const rows=state.data?.rows.filter(row=>`${row.actorUid} ${row.action} ${row.target} ${row.id}`.toLowerCase().includes(query.toLowerCase()))||[];
 function download(){const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),scope:'Displayed audit page only',records:rows},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=url;anchor.download='admin-audit-page.json';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return <section className="admin-audit" aria-label="Administrative audit trail"><div className="procedure-heading"><h2>{auditId?'Audit record':'Audit trail'}</h2><button type="button" disabled={!rows.length} onClick={download}>Export displayed records</button></div><div className="workspace-toolbar"><label>Audit category<select value={kind} onChange={event=>setFilters(value=>({...value,kind:event.target.value,cursor:null}))}>{[['all','All actions'],['users','User access'],['data','Data and jobs'],['moderation','Moderation']].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label><label>Find in displayed page<input type="search" value={query} onChange={event=>setFilters(value=>({...value,query:event.target.value}))} placeholder="Actor UID, action, target or ID"/></label><button type="button" onClick={state.refresh}>Refresh audit</button></div>{auditId&&<a href="#admin/operations?view=audit">All audit history →</a>}<QueryState state={state}><ol className="admin-findings">{rows.map(row=><li key={`${row.source}-${row.id}`} id={`audit-${row.id}`}><strong>{row.action} · {row.status}</strong><p>{row.reason||'No feedback recorded.'}</p><p className="procedure-note">{adminDate(row.createdAt)} · actor {row.actorUid||'Not recorded'} · target {row.target}</p>{row.source==='procedureModeration'&&row.target&&<a href={`#admin/procedures?case=${encodeURIComponent(row.target)}`}>Open moderation case →</a>}<details><summary>Change details</summary><pre className="admin-json">{JSON.stringify(row.summary,null,2)}</pre><small>Record {row.id}</small></details></li>)}</ol>{!rows.length&&<p>No matching records in this page. Continue to older history if available.</p>}<div className="procedure-actions">{cursor&&<button type="button" onClick={()=>setFilters(value=>({...value,cursor:null}))}>Newest events</button>}{state.data?.cursor&&<button type="button" onClick={()=>setFilters(value=>({...value,cursor:state.data!.cursor!}))}>Older events</button>}</div></QueryState>{state.error&&!auditId&&cursor&&<div className="procedure-actions"><button type="button" onClick={()=>setFilters(value=>({...value,cursor:null}))}>Newest events</button></div>}</section>;
}
