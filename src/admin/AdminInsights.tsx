import { adminDate, QueryState, useAdminQuery } from './admin-api';

type Accounts = {
  total:number; disabled:number; verified:number; admins:number; new30:number; previous30:number;
  weeks:number[]; signIns:number[]; tokenRefreshes?:number[]; limited:boolean; checkedAt:number;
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

function Distribution({title,rows}:{title:string;rows:Counts}) {
  const total = rows.reduce((sum,[,count])=>sum+count,0);
  return <section><h3>{title}</h3>{!total ? <p>No records</p> : rows.map(([label,count]) =>
    <div className="insight-bar" key={label}>
      <span>{label.replaceAll('_',' ')}</span><b>{count} · {Math.round(count/total*100)}%</b>
      <i><i style={{width:count/total*100+'%'}}/></i>
    </div>
  )}</section>;
}

export function AccountInsights() {
  const state = useAdminQuery<Accounts>('accountStats');
  const a = state.data;
  return <section className="account-insights">
    <div className="procedure-heading"><h2>Account overview</h2>
      <button onClick={state.refresh} disabled={state.loading}>Refresh statistics</button>
    </div>
    <QueryState state={state}>{a && <>
      <p>{a.limited ? 'Partial results · first 5,000 accounts' : 'All Firebase accounts'} · Checked {adminDate(a.checkedAt)}</p>
      <Metrics values={{Accounts:a.total,'New in 30 days':a.new30,'Verified emails':a.verified,Administrators:a.admins,Disabled:a.disabled}}/>
      <div className="insight-panels">
        <section><h3>New accounts by week</h3>
          <p>{a.new30} in the last 30 days · {a.previous30} in the previous 30</p>
          <div className="signup-weeks">{a.weeks.map((count,i)=>
            <div key={i} title={(7-i)*7+'–'+((8-i)*7-1)+' days ago'}>
              <b>{count}</b><i style={{height:count/Math.max(1,...a.weeks)*90+'px'}}/>
            </div>)}</div>
          <div className="admin-chart-dates"><span>8 weeks ago</span><span>Last 7 days</span></div>
        </section>
        <Distribution title="Most recent sign-in" rows={['Last 7 days','7–29 days ago','30+ days ago','Unknown'].map((label,i)=>[label,a.signIns[i]])}/>
      </div>
      {a.tokenRefreshes && a.tokenRefreshes[3] < a.total &&
        <p>Firebase recorded a token refresh for <strong>{a.tokenRefreshes[0].toLocaleString()}</strong> accounts in the last 7 days. Refreshes can include background activity.</p>}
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
