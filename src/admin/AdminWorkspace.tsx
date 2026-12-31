import { AdminOpportunities } from './AdminOpportunities';
import {useEffect} from 'react';
import {AdminLayout} from './AdminLayout';
import {AdminProcedures} from '../procedures/ProcedureAdmin';
import {AdminUsers} from './AdminUsers';
import {AdminData} from './AdminData';
import {AdminHiring} from './AdminHiring';
import {AdminAnalytics} from './AdminAnalytics';
import {AdminOperations} from './AdminOperations';
import {useAdminQuery,QueryState,adminDate,type AdminOverview} from './admin-api';
import {JobList} from './AdminJobs';
function Overview(){const state=useAdminQuery<AdminOverview>('overview'),data=state.data;return <section><div className="procedure-heading"><h2>Needs attention</h2><button type="button" onClick={state.refresh}>Refresh overview</button></div><QueryState state={state}>{data&&<><ul className="admin-priorities">
  <li><a href="#admin/procedures?tab=pending&search=&company=&year=&status=&oldest=true">
    <b>{data.pending}</b><strong>submissions awaiting review</strong>
    <span>{data.pending ? 'Oldest submitted ' + adminDate(data.oldestAt) : 'Queue clear'}</span>
    <em>Review submissions →</em>
  </a></li>
  <li><a href="#admin/procedures?view=discussion">
    <b>{data.reports}</b><strong>Open reports</strong>
    <span>{data.reports ? 'Content flagged by readers' : 'Inbox clear'}</span>
    <em>Open reports →</em>
  </a></li>
  <li><a href="#admin/operations">
    <b>{data.jobs.filter(job=>['failed','invalid','queued','running','uploading'].includes(job.state)).length}</b>
    <strong>Unfinished jobs</strong><span>Among the latest 12 jobs</span>
    <em>Check operations →</em>
  </a></li>
</ul>{data.lastError&&<p role="status">An admin request error was recorded at {adminDate(data.lastError.createdAt)}. <a href="#admin/operations">Review operations</a></p>}<section><h2>Publication freshness</h2><ul className="admin-record-list admin-publications">{data.batches.map(batch=><li key={batch.year}><a href="#admin/data"><strong data-active={Boolean(batch.activeVersion)}>Batch {batch.year}</strong><span>{batch.activeVersion?`Published ${adminDate(batch.publishedAt)}`:'No active publication'}</span></a></li>)}</ul></section><details><summary>Recent administrative jobs</summary>{data.jobs.length?<JobList jobs={data.jobs}/>:<p>No administrative jobs yet.</p>}</details><p className="procedure-note">Checked {adminDate(data.checkedAt)}. Counts come from application records; infrastructure and notification health require separate telemetry.</p></>}</QueryState></section>;}
export default function AdminWorkspace({section}:{section?:string}) {
 const params=new URLSearchParams(location.hash.split('?')[1]),jobId=params.get('job')||undefined,auditId=params.get('audit')||undefined;
 useEffect(()=>{document.title=`${section||'Administration'} · placd.xyz`;},[section]);
 if(section==='procedures')return <AdminProcedures/>;
 if(section==='opportunities')return <AdminLayout active="Opportunities"><AdminOpportunities/></AdminLayout>;
 if(section==='hiring')return <AdminLayout active="Hiring"><AdminHiring/></AdminLayout>;
 const label=section==='users'?'Users':section==='data'?'Data':section==='analytics'?'Analytics':section==='operations'?'Operations':'Overview';
 return <AdminLayout active={label}>{!section?<Overview/>:section==='users'?<AdminUsers/>:section==='data'?<AdminData jobId={jobId}/>:section==='analytics'?<AdminAnalytics/>:section==='operations'?<AdminOperations jobId={jobId} auditId={auditId}/>:<p>Admin page not found. <a href="#admin">Open administration</a></p>}</AdminLayout>;
}
