import { compressLogo } from '../lib/compress-logo';
import { PublishHoldButton } from '../ui/PublishHoldButton';
import {AdminLayout} from '../admin/AdminLayout';
import { ActionMenu } from '../ui/ActionMenu';
import {notify} from '../ui/AppUtilities';
import { FetchLoader } from '../ui/FetchLoader';
import { AppIcon } from '../ui/AppIcon';
import { ProcedureNavigation } from './ProcedureNavigation';
import { useEffect, useRef, useState } from 'react';
import { PortalShell } from '../app/Portal';
import { useAuth } from '../lib/auth';
import { callProcedure, getSubmission, procedureError } from './procedures-api';
import { community, usePaged, ageLabel, safeStored, storeSession, type Report } from '../community/community-api';
import { Markdown } from './ProcedureMarkdown';
import { useCompanies } from './ProcedureCommunity';
import { PageState } from '../community/CommunityPageState';
import { ConfirmAction } from './ProcedureUX';
import { experienceCompensation, postTitle, statusLabels, type CompanyProposal, type ProcedurePost, type ProcedureSubmission } from '../../shared/procedures';

type Overview = {oldestReportAt:number|null;pending:number;oldestAt:number|null;reports:number;questions:number;replies:number;reviewHours:number|null;checkedAt:number};
type Context = {snapshot:ProcedurePost & {companyProposal?: CompanyProposal};current:ProcedurePost|null;duplicates:{id:string;title:string}[]};
function lineChanges(before:string,after:string) {
  const a=before.split('\n').slice(0,300),b=after.split('\n').slice(0,300),matrix=Array.from({length:a.length+1},()=>new Uint16Array(b.length+1));
  for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)matrix[i][j]=a[i]===b[j]?matrix[i+1][j+1]+1:Math.max(matrix[i+1][j],matrix[i][j+1]);
  const result:{kind:string;text:string}[]=[];let i=0,j=0;
  while(i<a.length||j<b.length){if(i<a.length&&j<b.length&&a[i]===b[j]){result.push({kind:'same',text:a[i++]});j++;}else if(j<b.length&&(i===a.length||matrix[i][j+1]>=matrix[i+1][j]))result.push({kind:'added',text:b[j++]});else result.push({kind:'removed',text:a[i++]});}
  return result;
}
function OverviewPanel({ revision }: {revision:number}) {
  const [data,setData]=useState<Overview|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[attempt,setAttempt]=useState(0);
  useEffect(()=>{let active=true;setLoading(true);setError('');void community<Overview>('overview').then(result=>{if(active)setData(result);}).catch(cause=>{if(active)setError(procedureError(cause));}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[attempt,revision]);
  return <section className="procedure-card"><div className="procedure-heading"><h2>Moderation overview</h2><button disabled={loading} onClick={()=>setAttempt(value=>value+1)}><AppIcon name="refresh"/>Refresh overview</button></div>{loading&&<FetchLoader compact label="Checking moderation and service status…"/>}{error&&<p role="alert">{error} <button onClick={()=>setAttempt(value=>value+1)}>Retry</button></p>}{data&&!error&&<><div className="procedure-metrics"><p><a href="#admin/procedures?view=reviews"><strong>{data.pending}</strong> pending submissions</a></p><p><a href="#admin/procedures?view=discussion"><strong>{data.reports}</strong> open reports</a></p><p><strong>{data.oldestReportAt?ageLabel(data.oldestReportAt):'None'}</strong> oldest report</p><p><strong>{data.oldestAt?ageLabel(data.oldestAt):'None'}</strong> oldest pending</p><p><strong>{data.reviewHours===null?'No reviews yet':`${data.reviewHours.toFixed(1)}h`}</strong> average review time in latest 50 events</p></div><p>Last checked at {new Date(data.checkedAt).toLocaleTimeString()}. All notifications are delivered in the app.</p><p className="procedure-note">New submissions appear in the Admin review badge and pending inbox. Reports appear under Reports. Refresh your inbox when you are ready to check for new submissions.</p></>}</section>;
}
function useInboxPages<T>(rows:T[], filters:string, size:number) {
  const [requested,setPage]=useState(0);
  useEffect(()=>setPage(0),[filters]);
  const pages=Math.ceil(rows.length/size);
  const page=Math.max(0,Math.min(requested,pages-1));
  const start=page*size;
  return {
    rows:rows.slice(start,start+size),
    last:page+1>=pages,
    controls:rows.length>0 && <div className="inbox-pages">
      <span role="status">{start+1}–{Math.min(start+size,rows.length)} of {rows.length} loaded</span>
      {pages>1 && <>
        <button disabled={!page} onClick={()=>setPage(page-1)}>Previous</button>
        <button disabled={page+1>=pages} onClick={()=>setPage(page+1)}>Next</button>
      </>}
    </div>,
  };
}

function ModerationInbox({ changed }: {changed:()=>void}) {
 const [reasonFilter,setReasonFilter]=useState(''),state=usePaged<Report>('moderationInbox',{kind:'reports',reason:reasonFilter});
 const inbox=useInboxPages(state.rows,reasonFilter,3);
 const [reasons,setReasons]=useState<Record<string,string>>({}),[busy,setBusy]=useState<string|null>(null),[error,setError]=useState(''),[message,setMessage]=useState('');
 async function act(row:Report,action:string){const reason=reasons[row.id]?.trim();if(!reason){setError('Enter a reason before handling this report.');return;}setBusy(row.id);setError('');try{await community('resolveReport',{id:row.id,updatedAt:row.updatedAt,action,reason});state.remove(row.id);setMessage('Report resolved.');changed();}catch(cause){setError(procedureError(cause));}finally{setBusy(null);}}
 return <section><h2>Reported experiences</h2><div className="procedure-actions"><button disabled={state.loading} onClick={()=>{void state.refresh();changed();}}><AppIcon name="refresh"/>Refresh inbox</button><label>Report reason<select value={reasonFilter} onChange={event=>setReasonFilter(event.target.value)}><option value="">All reasons</option>{['outdated','incorrect','privacy','abuse','duplicate'].map(reason=><option key={reason}>{reason}</option>)}</select></label></div>{message&&<p className="procedure-success" role="status">{message}</p>}{error&&<p role="alert">{error}</p>}{inbox.controls}<div className="procedure-list">{inbox.rows.map(row=><article className="procedure-card" key={row.id}><h3>{row.companyName}</h3><p><strong className="admin-status" data-warning="true">{row.reason}</strong> · {ageLabel(row.createdAt)}</p><p>{row.details}</p><details><summary>Reported content</summary><Markdown body={row.content||'Content unavailable.'}/></details><a href={`#procedures/${row.postId}`}>Open experience<AppIcon name="arrow"/></a><p className="procedure-note">Add a reason to enable report actions.</p><label>Moderation reason<input value={reasons[row.id]||''} onChange={event=>setReasons(previous=>({...previous,[row.id]:event.target.value}))}/></label><div className="procedure-actions">{['dismiss','request_correction'].map(action=><button key={action} disabled={busy!==null||!reasons[row.id]?.trim()} onClick={()=>void act(row,action)}>{action==='dismiss'?'Dismiss report':'Request correction'}</button>)}<ConfirmAction label="Hide reported content" title="Hide this reported content?" description="Readers will no longer see the reported content. The contributor is notified and your reason is recorded." confirmLabel="Confirm hide" disabled={busy!==null||!reasons[row.id]?.trim()} onConfirm={()=>void act(row,'hide')}/></div></article>)}</div>{!state.loading&&!state.error&&!state.rows.length&&<p>No reports awaiting action.</p>}<PageState state={{...state,more:state.more && inbox.last}}/></section>;
}
function ReviewQueue({ changed }: {changed:()=>void}) {
  const params=new URLSearchParams(location.hash.split('?')[1]);
  const {companies}=useCompanies(),{user}=useAuth(),preferenceKey=`procedure-admin-queue:${user?.uid}`,stored={...safeStored<Record<string,any>>(preferenceKey,{}),...Object.fromEntries(params.entries())};
  const feedbackKey=`admin-feedback:${user?.uid}`,caseId=params.get('case')||'',urlFilters=params.toString();
  const feedbackDrafts=useRef(new Map<string,string>(Object.entries(safeStored<Record<string,string>>(feedbackKey,{})))),queueList=useRef<HTMLDivElement>(null),reviewHeading=useRef<HTMLHeadingElement>(null);
  const [tab,setTab]=useState<'pending'|'reviewed'|'published'>(['pending','reviewed','published'].includes(stored.tab)?stored.tab:'pending'),[search,setSearch]=useState(String(stored.search||'').slice(0,120)),[company,setCompany]=useState(String(stored.company||'').slice(0,120)),[year,setYear]=useState(String(stored.year||'').slice(0,4)),[status,setStatus]=useState(String(stored.status||'').slice(0,30)),[oldest,setOldest]=useState(stored.oldest!==false&&stored.oldest!=='false'),[selected,setSelected]=useState<ProcedureSubmission|null>(null),[context,setContext]=useState<Context|null>(null),[feedback,setFeedback]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[checks,setChecks]=useState([false,false,false]),[events,setEvents]=useState<{id:string;action:string;createdAt:number;feedback:string;revision:number}[]>([]),[message,setMessage]=useState('');
  const [companyLogo, setCompanyLogo] = useState(''), [uploadingLogo, setUploadingLogo] = useState(false), [logoError, setLogoError] = useState('');
  const [querySearch,setQuerySearch]=useState(search),[nextCase,setNextCase]=useState<ProcedureSubmission|null>(null),[lastAudit,setLastAudit]=useState('');
  useEffect(()=>{if(!caseId)return;let active=true;void getSubmission(caseId).then(row=>{if(active){if(row)setSelected(row);else setError('This case is no longer available.');}}).catch(cause=>{if(active)setError(procedureError(cause));});return()=>{active=false;};},[caseId]);
  useEffect(()=>{const timer=setTimeout(()=>setQuerySearch(search),300);return()=>clearTimeout(timer);},[search]);
  useEffect(()=>{const values=new URLSearchParams(urlFilters);if(!values.has('tab'))return;const tabValue=values.get('tab');if(tabValue==='pending'||tabValue==='reviewed'||tabValue==='published')setTab(tabValue);setSearch((values.get('search')||'').slice(0,120));setCompany((values.get('company')||'').slice(0,120));setYear((values.get('year')||'').slice(0,4));setStatus((values.get('status')||'').slice(0,30));setOldest(values.get('oldest')!=='false');},[urlFilters]);
  const state=usePaged<ProcedureSubmission>('queue',{tab,search:querySearch,company,year,status,oldest},true);
  useEffect(()=>storeSession(preferenceKey,{tab,search,company,year,status,oldest}),[preferenceKey,tab,search,company,year,status,oldest]);
  function writeFeedback(value:string){setFeedback(value);if(selected){feedbackDrafts.current.set(`${selected.id}:${selected.revision}`,value);storeSession(feedbackKey,Object.fromEntries(feedbackDrafts.current));}}
  const inbox=useInboxPages(state.rows,JSON.stringify([tab,querySearch,company,year,status,oldest]),8);
  function returnToQueue(){const button=selected?queueList.current?.querySelector<HTMLButtonElement>(`button[data-submission-id="${selected.id}"]`):null;setSelected(null);requestAnimationFrame(()=>button?.focus());}
  async function reloadSelected(){if(!selected)return;setBusy(true);try{const row=await getSubmission(selected.id);if(!row)throw new Error('This submission is no longer available.');feedbackDrafts.current.set(`${row.id}:${row.revision}`,feedback);setSelected(row);setError('');}catch(cause){setError(procedureError(cause));}finally{setBusy(false);}}
  useEffect(()=>{setSelected(null);setNextCase(null);},[tab,search,company,year,status,oldest]);
  useEffect(()=>{if(!selected)return;let active=true;setCompanyLogo('');setUploadingLogo(false);setLogoError('');setContext(null);setFeedback(feedbackDrafts.current.get(`${selected.id}:${selected.revision}`)||'');requestAnimationFrame(()=>{reviewHeading.current?.focus({preventScroll:true});reviewHeading.current?.closest('.procedure-admin-grid')?.scrollIntoView({block:'start'});});setChecks([false,false,false]);setEvents([]);setError('');void Promise.all([community<Context>('reviewContext',{id:selected.id,revision:selected.revision}),community<typeof events>('timeline',{submissionId:selected.id})]).then(([result,history])=>{if(active){setContext(result);setEvents(history);}}).catch(cause=>{if(active)setError(procedureError(cause));});return()=>{active=false;};},[selected]);
  async function decide(decision:string){if(!selected||uploadingLogo)return;setBusy(true);setError('');try{await callProcedure('reviewProcedure',{id:selected.id,revision:selected.revision,decision,feedback,...(decision==='approved'&&companyLogo?{companyLogo}:{})});state.remove(selected.id);feedbackDrafts.current.delete(`${selected.id}:${selected.revision}`);storeSession(feedbackKey,Object.fromEntries(feedbackDrafts.current));setNextCase(inbox.rows.find(row=>row.id!==selected.id)||null);setLastAudit(`${selected.id}-${selected.revision}-reviewed`);setSelected(null);notify(decision==='approved'?'Experience approved.':decision==='changes_requested'?'Changes requested.':'Submission rejected.');setMessage('Review saved. Choose the next submission from your queue.');changed();requestAnimationFrame(()=>queueList.current?.querySelector<HTMLButtonElement>('button[data-submission-id]')?.focus({preventScroll:true}));}catch(cause){setError(procedureError(cause));}finally{setBusy(false);}}
  async function prepareCompanyLogo(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    setLogoError('');
    setUploadingLogo(true);
    try {
      const logo = await compressLogo(file);
      if (input.isConnected) setCompanyLogo(logo);
    } catch (cause) {
      if (input.isConnected) setLogoError(procedureError(cause));
    } finally {
      input.value = '';
      if (input.isConnected) setUploadingLogo(false);
    }
  }
  async function savePublishedLogo() {
    if (!selected || !context?.current?.published || !companyLogo || busy || uploadingLogo) return;
    const current = context.current;
    setBusy(true);
    setError('');
    try {
      const { logo } = await community<{ logo: string }>('setExperienceCompanyLogo', {
        id: selected.id, expectedRevision: current.revision, expectedLogo: current.companyLogo ?? null, logo: companyLogo,
      });
      setContext(previous => previous?.current === current ? { ...previous, current: { ...current, companyLogo: logo } } : previous);
      setCompanyLogo('');
      notify('Company logo saved.');
    } catch (cause) {
      setError(procedureError(cause));
    } finally {
      setBusy(false);
    }
  }
  async function hide(){if(!selected||!feedback.trim()||!context?.current?.published){setError('Load the published version and enter a reason before unpublishing.');return;}setBusy(true);try{const result=await callProcedure<{auditId?:string}>('unpublishProcedure',{id:selected.id,expectedRevision:context.current.revision,reason:feedback});setLastAudit(result.auditId||'');state.remove(selected.id);feedbackDrafts.current.delete(`${selected.id}:${selected.revision}`);setSelected(null);notify('Experience made private.');setMessage('Approved experience made private. The contributor has been notified.');changed();}catch(cause){setError(procedureError(cause));}finally{setBusy(false);}}
  async function remove(){if(!selected||!feedback.trim()){setError('Enter a reason before deleting this experience.');return;}setBusy(true);setError('');try{const result=await callProcedure<{auditId?:string}>('deleteProcedure',{id:selected.id,expectedRevision:context?.current?.revision??selected.revision,reason:feedback});setLastAudit(result.auditId||'');state.remove(selected.id);feedbackDrafts.current.delete(`${selected.id}:${selected.revision}`);setSelected(null);notify('Experience deleted permanently.');setMessage('Experience and related discussion deleted. The contributor has been notified.');changed();}catch(cause){setError(procedureError(cause));}finally{setBusy(false);}}
  const reviewedLogo = context?.current?.companyKey === context?.snapshot.companyKey ? context?.current?.companyLogo : undefined;
  const templates=[['','Choose feedback template'],['Please specify the recruitment rounds you personally attended and which stages your account does not cover.','Clarify rounds / coverage'],['Please remove private contact information or confidential material before resubmitting.','Remove private information'],['Please add specific questions, test format or preparation advice from your own experience.','Add firsthand detail']];
  return <section className="review-inbox">{message&&<p className="procedure-success" role="status">{message} {lastAudit&&<a href={`#admin/operations?audit=${lastAudit}`}>View audit record</a>}</p>}{nextCase&&!selected&&<button type="button" onClick={()=>{setSelected(nextCase);setNextCase(null);}}>Review next submission</button>}<div className="procedure-actions admin-queue-toolbar"><button className="text-button" aria-pressed={tab==='pending'} onClick={()=>{setTab('pending');setStatus('');}}><AppIcon name="clock"/>Pending / inbox</button><button className="text-button" aria-pressed={tab==='reviewed'} onClick={()=>{setTab('reviewed');setStatus('');}}><AppIcon name="check"/>Reviewed</button><button className="text-button" aria-pressed={tab==='published'} onClick={()=>{setTab('published');setStatus('');}}><AppIcon name="book"/>Published</button><button disabled={busy||state.loading} onClick={()=>{void state.refresh();changed();}}><AppIcon name="refresh"/>Refresh review queue</button><button type="button" onClick={()=>{const query=new URLSearchParams({tab,search,company,year,status,oldest:String(oldest)});void navigator.clipboard.writeText(`${location.origin}${location.pathname}#admin/procedures?${query}`).then(()=>notify('Queue link copied.')).catch(()=>setError('Could not copy the queue link.'));}}>Copy queue link</button><a href="#procedures"><AppIcon name="search"/>Browse experiences</a></div><div className="workspace-toolbar"><label>Search submissions<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Company, title or role"/></label>{(search || company || year || status) && <button type="button" onClick={()=>{
      setSearch(''); setQuerySearch(''); setCompany(''); setYear(''); setStatus('');
    }}>Clear filters</button>}
    <details className="workspace-filter-panel"><summary>Filter review queue</summary><div className="procedure-filters admin-queue-filters"><label>Review company<select aria-label="Review company" value={company} onChange={e=>setCompany(e.target.value)}><option value="">All companies</option>{companies.map(row=><option key={row.key} value={row.key}>{row.name}</option>)}</select></label><label>Review appearance year<input value={year} type="number" onChange={e=>setYear(e.target.value)}/></label><label>Review status<select aria-label="Review status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">Any status</option>{(tab==='pending'?['pending']:['draft','pending','approved','changes_requested','rejected']).map(value=><option key={value} value={value}>{statusLabels[value as keyof typeof statusLabels]}</option>)}</select></label><label>Queue order<select value={oldest?'oldest':'newest'} onChange={e=>setOldest(e.target.value==='oldest')}><option value="oldest">Oldest first</option><option value="newest">Newest first</option></select></label></div></details></div>{error&&<p role="alert">{error} <button aria-busy={busy} disabled={busy} onClick={()=>selected?void reloadSelected():void state.refresh()}>{selected?'Reload latest submission':'Retry review queue'}</button></p>}
    <div className={`procedure-admin-grid ${selected?'has-selection':''}`}><div ref={queueList} hidden={Boolean(selected)}>{!state.loading&&!state.rows.length&&!state.error&&<p>{state.more?'No matches in this page; load more to continue.':`No ${tab} submissions.`}</p>}{inbox.controls}<div className="inbox-list">{inbox.rows.map(row=><button className="procedure-review-item inbox-row" key={row.id} data-submission-id={row.id} aria-busy={busy} disabled={busy} aria-pressed={selected?.id===row.id} onClick={()=>{state.rememberScroll();setSelected(row);}}><strong>{row.companyName||row.draft.companyKey}</strong><span className="inbox-summary">
        <b>{row.draft.title || row.draft.role || 'Experience'}</b>
        <small>{[row.draft.appearanceYear,'Revision '+row.revision,'#'+row.id.slice(-6)].filter(Boolean).join(' · ')}</small>
      </span>
      <span className="admin-status" data-warning={row.status !== 'approved'}>{statusLabels[row.status]}</span><span>{row.status==='pending' ? ageLabel(row.updatedAt) : new Date(row.updatedAt).toLocaleDateString('en-GB')}</span>
      <span className="inbox-open">{row.status==='pending'?'Review':'View'} →</span></button>)}</div><PageState state={{...state,more:state.more && inbox.last}}/></div>
    {selected&&<article className="procedure-card procedure-review-detail"><div className="review-navigation"><button type="button" disabled={busy} onClick={returnToQueue}><AppIcon name="back"/>Back to review queue</button><a href={`#admin/procedures?case=${selected.id}`}>Link to this case</a></div><h2 ref={reviewHeading} tabIndex={-1}>{selected.companyName}</h2><p>{statusLabels[selected.status]} · Revision {selected.revision}</p>{!context&&!error&&<FetchLoader variant="article" label="Loading submitted snapshot…"/>}{context&&<><p>{context.snapshot.appearanceYear && context.snapshot.appearanceYear+' · '}{context.snapshot.coverage} · {context.snapshot.outcome} · {context.snapshot.authorName}</p>{context.snapshot.companyProposal && <section className="procedure-feedback">
      <h3>Proposed company details</h3>
      <p>{context.snapshot.companyProposal.name} · {context.snapshot.companyProposal.employmentType} · {context.snapshot.role}</p>
      {context.snapshot.companyProposal.compensation !== undefined && <p>{experienceCompensation(context.snapshot.companyProposal)}</p>}
    </section>}{context.snapshot.summary&&<p>{context.snapshot.summary}</p>}<Markdown body={context.snapshot.body}/>{context.current?.published&&<details><summary>Compare with the approved version</summary><div className="procedure-compare"><section><h3>Currently approved</h3><p>{postTitle(context.current)} · {context.current.appearanceYear} · {context.current.role} · {context.current.coverage} · {context.current.outcome}</p><p>{context.current.summary}</p><p>{(context.current.rounds||[]).join(', ')}</p><Markdown body={context.current.body}/></section><section><h3>Submitted revision</h3><p>{postTitle(context.snapshot)} · {context.snapshot.appearanceYear} · {context.snapshot.role} · {context.snapshot.coverage} · {context.snapshot.outcome}</p><p>{context.snapshot.summary}</p><p>{(context.snapshot.rounds||[]).join(', ')}</p><Markdown body={context.snapshot.body}/></section></div><h3>Body changes</h3><p className="procedure-note">Line comparison covers the first 300 lines; full versions are shown above.</p><pre className="procedure-diff">{lineChanges(context.current.body,context.snapshot.body).map((line,index)=><span className={`diff-${line.kind}`} key={index}>{line.kind==='added'?'+':line.kind==='removed'?'-':' '} {line.text}{'\n'}</span>)}</pre></details>}{context.duplicates.length>0&&<div className="procedure-feedback"><strong>Possible duplicate wording</strong>{context.duplicates.map(row=><p key={row.id}><a href={`#procedures/${row.id}`}>{row.title}</a></p>)}<p>Exact-body matches among the latest 100 approved experiences. Review the context before deciding.</p></div>}</>}
      {context?.snapshot.companyProposal && (selected.status === 'pending' || context.current?.published && context.current.revision === selected.revision) &&
        <fieldset className="announcement-logo" key={`${selected.id}:${selected.revision}`}>
          <legend>Company logo</legend>
          <label>Upload company logo (optional)<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy || uploadingLogo} onChange={event => void prepareCompanyLogo(event.currentTarget)} /></label>
          {uploadingLogo && <p role="status">Preparing logo…</p>}
          {logoError && <p role="alert">{logoError}</p>}
          {(companyLogo || reviewedLogo) && <div className="announcement-logo-preview">
            <img src={companyLogo || reviewedLogo} width={48} height={48} alt={companyLogo ? 'Company logo preview' : 'Published company logo'} />
            {companyLogo && <button type="button" disabled={busy || uploadingLogo} onClick={() => { setCompanyLogo(''); setLogoError(''); }}>Clear logo selection</button>}
          </div>}
          {selected.status === 'pending'
            ? <p className="procedure-note">The logo will appear on the experience after approval.</p>
            : <button type="button" className="action-button" disabled={busy || uploadingLogo || !companyLogo} onClick={() => void savePublishedLogo()}>Save company logo</button>}
        </fieldset>}
      <div className="admin-review-controls"><h3>{selected.status === "pending" ? "Review decision" : "Publication controls"}</h3><details><summary>Review checklist · {checks.filter(Boolean).length} of 3</summary><fieldset className="procedure-checklist"><legend>Review checklist</legend>{['Firsthand rounds and coverage are clear','Questions and preparation advice are understandable','No private or confidential material'].map((label,index)=><label key={label}><input type="checkbox" checked={checks[index]} onChange={e=>setChecks(previous=>previous.map((value,i)=>i===index?e.target.checked:value))}/>{label}</label>)}</fieldset></details><details><summary>Feedback templates</summary><label>Feedback template<select value="" onChange={e=>{if(e.target.value)writeFeedback(e.target.value);}}>{templates.map(([value,label])=><option key={label} value={value}>{label}</option>)}</select></label></details><label>Review feedback / unpublish reason<textarea aria-label="Review feedback / unpublish reason" rows={3} maxLength={2000} value={feedback} onChange={e=>writeFeedback(e.target.value)}/></label><details><summary>Preview contributor notification</summary><p><strong>Experience approved:</strong> {feedback||'Your experience is now available to readers.'}</p><p><strong>Changes requested / Submission rejected:</strong> {feedback||'Add feedback before choosing either decision.'}</p></details><p className="procedure-note">{selected.status === 'pending' ? context?.snapshot.companyProposal ? 'Approve to publish this revision and add the company if it is still missing. Requesting changes or rejecting requires feedback.' : 'Approve to publish this revision. Requesting changes or rejecting requires feedback.' : 'Enter a reason before changing publication status.'}</p></div><div className="procedure-actions procedure-decision-bar">{selected.status==='pending'&&<><PublishHoldButton className="action-button" disabled={busy||uploadingLogo||!context} onConfirm={()=>void decide('approved')}><AppIcon name="check"/>{busy?'Saving…':'Hold to approve'}</PublishHoldButton><button disabled={busy||!context||!feedback.trim()} className="control-warning" onClick={()=>void decide('changes_requested')}><AppIcon name="pen"/>Request changes</button><ConfirmAction label="Reject" icon="close" title="Reject this submitted revision?" description="The contributor receives your feedback and can revise their experience. Any previously approved version stays public." confirmLabel="Confirm rejection" disabled={busy||!context||!feedback.trim()} onConfirm={()=>void decide('rejected')}/></>}{(selected.hasPublished||context?.current)&&<ActionMenu label="Publication actions"><ConfirmAction label="Make private (unpublish)" icon="eye" title="Make this experience private?" description="This removes the approved version from readers immediately. Your reason is recorded and the contributor is notified. You can still review the record in the admin queue." confirmLabel="Confirm make private" disabled={busy||!context?.current?.published||!feedback.trim()} onConfirm={()=>void hide()}/><ConfirmAction label="Delete permanently" icon="close" title="Delete this experience permanently?" description="This removes the experience, its revisions, votes, questions and reports. The contributor is notified and the action is audited. This cannot be undone." confirmLabel="Confirm delete" disabled={busy||!feedback.trim()} onConfirm={()=>void remove()}/></ActionMenu>}</div><details><summary>Review history and notifications</summary>{events.map(event=><p key={event.id}>{new Date(event.createdAt).toLocaleString('en-GB')} · {event.action.replaceAll('_', ' ')} · Revision {event.revision}{event.feedback&&`. ${event.feedback}`}</p>)}</details>
    </article>}</div></section>;
}
export function AdminProcedures() {
  const {admin,user}=useAuth(),viewKey=`procedure-admin-view:${user?.uid}`,[view,setView]=useState(()=>{
    const query = new URLSearchParams(location.hash.split('?')[1]);
    if (query.has('tab') || query.has('case')) return 'reviews';
    return query.get('view') === 'discussion' ? 'discussion' : safeStored(viewKey,'reviews');
  }),[revision,setRevision]=useState(0);
  useEffect(()=>{const handle=()=>{const value=new URLSearchParams(location.hash.split('?')[1]).get('view');if(value==='discussion'||value==='reviews')setView(value);};window.addEventListener('hashchange',handle);return()=>window.removeEventListener('hashchange',handle);},[]);
  useEffect(()=>{storeSession(viewKey,view);document.title='Moderation · Placement Stats KJSCE';},[viewKey,view]);
  return <AdminLayout active="Moderation"><div className="procedure-ui">{admin?<><details><summary>Moderation overview</summary><OverviewPanel revision={revision}/></details><div className="procedure-actions admin-workspace-tabs"><button aria-pressed={view==='reviews'} onClick={()=>setView('reviews')}><AppIcon name="shield"/>Experience reviews</button><button aria-pressed={view==='discussion'} onClick={()=>setView('discussion')}><AppIcon name="bell"/>Reports</button></div>{view==='reviews'?<ReviewQueue changed={()=>setRevision(value=>value+1)}/>:<ModerationInbox changed={()=>setRevision(value=>value+1)}/>}</>:<p role="alert">Admin access is required. Contact the app owner if you need access.</p>}</div></AdminLayout>;
}
