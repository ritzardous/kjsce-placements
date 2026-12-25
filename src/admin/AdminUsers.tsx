import { AccountInsights } from './AdminInsights';
import {OperationStatus} from '../ui/OperationStatus';
import {useEffect,useRef,useState} from 'react';
import {useAuth} from '../lib/auth';
import {ActionMenu} from '../ui/ActionMenu';
import {ConfirmAction} from '../procedures/ProcedureUX';
import {adminCall,useAdminQuery,QueryState,adminDate,AuditLink} from './admin-api';
import {procedureError} from '../procedures/procedures-api';
import {useSessionState} from '../app/use-session-state';
type UserRow={uid:string;name:string;email:string;role:string;disabled:boolean;createdAt:string;lastSignIn:string|null;lastTokenRefresh?:string|null;verified:boolean};
type UserDetail=UserRow&{canAssignRoles?:boolean;accessVersion:number;suspended:boolean;contributions:number;reports:number};
type UserSort = 'directory' | 'sign-in' | 'refresh';
export function AdminUsers(){
  const [revision,setRevision] = useState(0);
  const resultTrigger=useRef<HTMLButtonElement|null>(null);
  const directorySearch=useRef<HTMLInputElement>(null);
  const {user}=useAuth();
  const [paging,setPaging]=useSessionState<{query:string;cursor:string|null;sort?:UserSort}>(`admin-users:${user?.uid||'anon'}`,{query:'',cursor:null,sort:'directory'});
  const sort: UserSort = paging.sort === 'sign-in' || paging.sort === 'refresh' ? paging.sort : 'directory';
  const [search,setSearch]=useState(paging.query),[selected,setSelected]=useState('');
  const [visibleMatches, setVisibleMatches] = useState(50);
  const state=useAdminQuery<{rows:UserRow[];cursor:string|null;scanned:number;limited?:boolean}>('users',{search:paging.query,sort,...(paging.cursor?{cursor:paging.cursor}:{})});
  const results = state.data;
  const isSearch = Boolean(paging.query);
  function openPage(query: string, cursor: string | null = null, nextSort: UserSort = sort) {
    setSelected('');
    setVisibleMatches(50);
    setPaging({query,cursor,sort:nextSort});
  }
  return <section className="admin-users">
    <AccountInsights key={revision} onOpenDirectory={()=>directorySearch.current?.focus()}/>
    <section className="admin-account-directory" aria-label="Account directory">
    <h2>Account directory</h2>
    <form className="workspace-toolbar" onSubmit={event=>{event.preventDefault();openPage(search.trim());}}>
      <label>Find a user<input ref={directorySearch} value={search} maxLength={254} type="search" placeholder="Name, email or UID" onChange={event=>setSearch(event.target.value)}/></label>
      <button type="submit" className="action-button">Search users</button>
      {(search || paging.query) && <button type="button" onClick={()=>{setSearch('');openPage('');}}>Clear search</button>}
    </form>
    <p className="procedure-note">Search by name, UID or email, including linked Google addresses. Partial searches check up to 1,000 accounts at a time.</p>
    <div className="admin-split">
      <section aria-label="User results">
        <QueryState state={state}>{results && <>
          <p className="procedure-note" role="status">{isSearch
            ? `${results.rows.length} ${results.rows.length === 1 ? 'match' : 'matches'} among ${results.scanned.toLocaleString()} checked`
            : `${results.rows.length} accounts on this page${results.limited ? ` (sorted from first ${results.scanned.toLocaleString()})` : ''}`}</p>
          <label className="workspace-toolbar">Sort accounts
            <select value={sort} onChange={event=>openPage(paging.query,null,event.target.value as UserSort)}>
              <option value="directory">Directory order</option>
              <option value="sign-in">Most recent sign-in</option>
              <option value="refresh">Most recent token refresh</option>
            </select>
          </label>
          <ul className="admin-record-list admin-user-results">{results.rows.slice(0,visibleMatches).map(row=>
            <li key={row.uid}><button type="button" aria-pressed={selected===row.uid} onClick={event=>{resultTrigger.current=event.currentTarget;setSelected(row.uid);}}>
              <strong>{row.name||'Unnamed account'}</strong><span>{row.email||row.uid}</span>
              <small>{sort==='refresh'?'Token refresh · '+adminDate(row.lastTokenRefresh):'Last sign-in · '+adminDate(row.lastSignIn)}</small>
              <small className="admin-status" data-warning={row.disabled}>{row.role} · {row.disabled?'Suspended':'Active'}</small>
            </button></li>)}</ul>
          {!results.rows.length && <p>{results.cursor ? 'No matches in this batch. Continue searching to check the remaining accounts.' : isSearch ? 'No matching users in this batch.' : 'No accounts on this page.'}</p>}
          <div className="procedure-actions">
            {results.rows.length > visibleMatches && <button type="button" onClick={()=>setVisibleMatches(value=>value+50)}>Show more matches</button>}
            {paging.cursor && <button type="button" onClick={()=>openPage(paging.query)}>First page</button>}
            {results.cursor && <button type="button" onClick={()=>openPage(paging.query,results.cursor)}>{isSearch ? 'Continue searching' : 'Next 50 accounts'}</button>}
          </div>
        </>}</QueryState>
        {state.error&&paging.cursor&&<div className="procedure-actions"><button type="button" onClick={()=>openPage(paging.query)}>Start from first page</button></div>}
      </section>
      {selected ? <UserPanel onChanged={()=>{state.refresh();setRevision(value=>value+1);}} key={selected} uid={selected} onClose={()=>{
        const target=document.querySelector<HTMLButtonElement>('.admin-user-results button[aria-pressed=true]')??resultTrigger.current;
        setSelected('');
        requestAnimationFrame(()=>target?.focus());
      }}/> : <p className="admin-empty">Select a user to review their account and access.</p>}
    </div>
    </section>
  </section>;
}
function UserPanel({uid,onClose,onChanged}:{onChanged:()=>void;uid:string;onClose:()=>void}){
  const {user}=useAuth(),state=useAdminQuery<UserDetail>('user',{uid}),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[auditId,setAuditId]=useState('');
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{if(state.data){heading.current?.focus({preventScroll:true});if(matchMedia('(max-width:760px)').matches)heading.current?.closest('.admin-detail')?.scrollIntoView({block:'start'});}},[state.data?.uid]);
  const row=state.data,disabled=busy||reason.trim().length<8||uid===user?.uid;
  async function change(operation:string,role?:string){if(!row||busy)return;setBusy(true);setError('');setAuditId('');try{const result=await adminCall<{auditId:string}>('changeUser',{uid,operation,...(role?{role}:{}),reason,expectedVersion:row.accessVersion,requestId:crypto.randomUUID()});setAuditId(result.auditId);onChanged();setReason('');state.refresh();}catch(cause){setError(procedureError(cause));state.refresh();}finally{setBusy(false);}}
  return <section className="admin-detail procedure-card" aria-label="User details" aria-busy={busy}><button type="button" disabled={busy} onClick={onClose}>← Back to user results</button><QueryState state={state}>{row&&<><h2 ref={heading} tabIndex={-1}>{row.name||'User account'}</h2><p>{row.email}</p><dl className="admin-facts"><dt>UID</dt><dd>{row.uid}</dd><dt>Access</dt><dd>{row.disabled||row.suspended?'Suspended':'Active'} · {row.role}</dd><dt>Created</dt><dd>{adminDate(row.createdAt)}</dd><dt>Email verification</dt><dd>{row.verified ? 'Verified' : 'Unverified'}</dd><dt>Last sign-in</dt><dd>{adminDate(row.lastSignIn)}</dd><dt>Last token refresh</dt><dd>{adminDate(row.lastTokenRefresh)}</dd><dt>Content</dt><dd>{row.contributions} contributions · {row.reports} reports</dd></dl><p className="procedure-note">Firebase refreshes tokens during signed-in sessions. This timestamp can include background activity.</p><button type="button" disabled={busy} onClick={state.refresh}>Reload account</button>{uid===user?.uid?<p>Your own access is protected. Another authorised administrator must make changes.</p>:<><h3>Manage access</h3><label>Reason for access change<textarea value={reason} maxLength={500} rows={3} onChange={event=>setReason(event.target.value)}/></label><p className="procedure-note">At least 8 characters. Changes are recorded; session revocation requires the user to sign in again.</p><div className="procedure-actions"><ConfirmAction label={row.disabled||row.suspended?'Restore account':'Suspend account'} title={row.disabled||row.suspended?'Restore this account?':'Suspend this account?'} description={row.disabled||row.suspended?'This user can sign in and use the app again.':'Existing sessions lose access. Their writing and account data are retained.'} confirmLabel="Confirm access change" disabled={disabled} onConfirm={()=>void change(row.disabled||row.suspended?'restore':'suspend')}/><ActionMenu label="Other access actions"><ConfirmAction label="Revoke sessions" title="End this user’s sessions?" description="The user must sign in again. Their account and content are retained." confirmLabel="Revoke sessions" disabled={disabled} onConfirm={()=>void change('revoke')}/>{row.canAssignRoles&&<ConfirmAction label={row.role==='admin'?'Remove admin role':'Grant admin role'} title="Change administrator access?" description="This changes access to private administrative tools and is recorded in the audit trail." confirmLabel="Change role" disabled={disabled} onConfirm={()=>void change('role',row.role==='admin'?'user':'admin')}/>}</ActionMenu></div></>}</>}</QueryState>{busy&&<OperationStatus label="Saving access change…"/>}{error&&<p role="alert">{error}</p>}{auditId&&<p role="status">Access change saved. <AuditLink id={auditId}/></p>}</section>;
}
