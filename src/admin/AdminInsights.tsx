import { adminDate, QueryState, useAdminQuery } from './admin-api';
import { useState, type ReactNode } from 'react';

type Accounts = {
  total:number; disabled:number; verified:number; admins:number; new30:number; previous30:number;
  daily?:{date:string; joined:number; latestLogin:number; latestRefresh:number}[];
  weeks:number[]; signIns:number[]; tokenRefreshes?:number[]; verifiedNew30?:number; limited:boolean; checkedAt:number;
};
type Counts = [string, number][];
export type Insights = {
  actions:Counts; reasons:Counts; openReports:number; medianHours:number|null;
  published:number; authors:number; companies:number; upvotes:number;
};

function Metrics({values}:{values:Record<string,number>}) {
  return <dl className="insight-metrics">{Object.entries(values).map(([label,value]) =>
    <div key={label}><dt>{label}</dt><dd>{value.toLocaleString()}</dd></div>
  )}</dl>;
}

function Distribution({title,rows,controls}:{title:string;rows:Counts;controls?:ReactNode}) {
  const total = rows.reduce((sum,[,count])=>sum+count,0);
  return <section>{controls}<h3>{title}</h3>{!total ? <p>No records</p> : rows.map(([label,count]) =>
    <div className="insight-bar" key={label}>
      <span>{label.replaceAll('_',' ')}</span><b>{count} · {Math.round(count/total*100)}%</b>
      <i><i style={{width:count/total*100+'%'}}/></i>
    </div>
  )}</section>;
}

export function AccountInsights({onOpenDirectory}:{onOpenDirectory:()=>void}) {
  const state = useAdminQuery<Accounts>('accountStats');
  const [activity,setActivity] = useState<'sign-in'|'refresh'>('sign-in');
  const a = state.data;
  const refreshView = activity === 'refresh' && Boolean(a?.tokenRefreshes);
  const counts = refreshView ? a?.tokenRefreshes : a?.signIns;
  return <section className="account-insights">
    <div className="procedure-heading"><h2>Account overview</h2>
      <div className="procedure-actions">
        <button onClick={state.refresh} disabled={state.loading}>Refresh statistics</button>
        <button onClick={onOpenDirectory}>Find an account</button>
      </div>
    </div>
    <QueryState state={state}>{a && <>
      <p>{a.limited ? 'Partial results · first 5,000 accounts' : 'All Firebase accounts'} · Checked {adminDate(a.checkedAt)}</p>
      <Metrics values={{Accounts:a.total,'New in 7 days':a.weeks.at(-1)??0,'Signed in within 7 days':a.signIns[0],'Verified emails':a.verified,Disabled:a.disabled}}/>
      {a.daily && <section className="account-days">
        <h3>Daily account activity · IST</h3>
        <table aria-label="Last seven calendar days in India">
          <thead><tr><th>Day</th><th>New</th><th>Latest login</th><th>Latest refresh</th></tr></thead>
          <tbody>{a.daily.map((row,index)=><tr key={row.date}>
            <th scope="row">{index===0?'Today':new Date(row.date).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'})}</th>
            <td>{row.joined}</td><td>{row.latestLogin}</td><td>{row.latestRefresh}</td>
          </tr>)}</tbody>
        </table>
        <p>Each account counts only on its latest login and latest token refresh dates. Earlier counts can drop as people return. Refreshes can happen in the background.</p>
        <a href="https://analytics.google.com/analytics/web/#/p558053528/reports/dashboard" target="_blank" rel="noopener noreferrer">Open Google Analytics ↗</a>
        <p>In Reports → Engagement → Events, search for “login” to see recorded sign-ins, including repeat visits with a new login.</p>
      </section>}
      <div className="insight-panels">
        <section><h3>New accounts by week</h3>
          <p><strong>{a.new30.toLocaleString()}</strong> in the last 30 days · {a.previous30.toLocaleString()} in the previous 30</p>
          <div className="signup-weeks">{a.weeks.map((count,i)=>
            <div key={i} title={(7-i)*7+'–'+((8-i)*7-1)+' days ago'}>
              <b>{count}</b><i style={{height:count/Math.max(1,...a.weeks)*90+'px'}}/>
            </div>)}</div>
          <div className="admin-chart-dates"><span>8 weeks ago</span><span>Last 7 days</span></div>
          {a.verifiedNew30!==undefined&&<p>{a.verifiedNew30.toLocaleString()} of {a.new30.toLocaleString()} accounts created in the last 30 days have verified email.</p>}
        </section>
        <Distribution title={refreshView?'Most recent token refresh':'Most recent sign-in'} rows={['Last 7 days','7–29 days ago','30+ days ago','Unknown'].map((label,i)=>[label,counts?.[i]??0])} controls={a.tokenRefreshes&&<div className="account-activity-switch" role="group" aria-label="Account activity metric">
          <button type="button" aria-pressed={!refreshView} onClick={()=>setActivity('sign-in')}>Sign-ins</button>
          <button type="button" aria-pressed={refreshView} onClick={()=>setActivity('refresh')}>Token refreshes</button>
        </div>}/>
      </div>
      <p>{a.admins.toLocaleString()} administrators · {(a.total-a.verified).toLocaleString()} accounts with unverified email{refreshView&&'. Token refreshes can happen in the background.'}</p>
    </>}</QueryState>
  </section>;
}

export function CommunityInsights({data,days}:{data:Insights;days:number}) {
  return <>
    <h2>Moderation · {days} days</h2>
    <p>Median review time · {data.medianHours === null ? 'No measurements' : data.medianHours.toFixed(1)+'h'} · {data.openReports} reports filed this period still open</p>
    <div className="insight-panels">
      <Distribution title="Recorded actions" rows={data.actions}/>
      <Distribution title="Report reasons" rows={data.reasons}/>
    </div>
    <h2>Currently published · all dates</h2>
    <Metrics values={{Experiences:data.published,Companies:data.companies,Contributors:data.authors,Likes:data.upvotes}}/>
  </>;
}
