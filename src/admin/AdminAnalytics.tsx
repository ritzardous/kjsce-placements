import { CommunityInsights, type Insights } from './AdminInsights';
import {useState} from 'react';
import {useAdminQuery,QueryState,adminDate} from './admin-api';
type Analytics={insights?:Insights;days:number;daily:{date:string;submissions:number;approvals:number;reports:number}[];reviewHours:number|null;reviewCount:number;coverage:{label:string;count:number}[];limited:boolean;checkedAt:number;definitions:string};
export function AdminAnalytics(){
 const [days,setDays]=useState(30),state=useAdminQuery<Analytics>('analytics',{days}),data=state.data;
 const totals=data?.daily.reduce((sum,row)=>({submissions:sum.submissions+row.submissions,approvals:sum.approvals+row.approvals,reports:sum.reports+row.reports}),{submissions:0,approvals:0,reports:0});
 const [metric,setMetric]=useState<'submissions'|'approvals'|'reports'>('submissions');
 const [day,setDay]=useState<number|null>(null);
 const [filter,setFilter]=useState('');
 const daily=data?.daily ?? [];
 const index=Math.min(day ?? daily.length-1,daily.length-1);
 const selected=daily[index];
 const peak=Math.max(0,...daily.map(row=>row[metric]));
 const coverage=(data?.coverage ?? []).filter(row=>row.label.toLowerCase().replace(/[-_]/g,' ').includes(filter.trim().toLowerCase().replace(/[-_]/g,' '))).sort((a,b)=>b.count-a.count);
 const coveragePeak=Math.max(1,...(data?.coverage ?? []).map(row=>row.count));
 return <section><div className="workspace-toolbar"><label>Analytics period<select value={days} onChange={event=>{setDays(Number(event.target.value));setDay(null);}}>{[7,30,90].map(value=><option key={value} value={value}>{value} days</option>)}</select></label><button type="button" onClick={state.refresh}>Refresh analytics</button></div><QueryState state={state}>{data&&<>{data.limited&&<p role="status">This period exceeds the 5,000-record limit for a source. Results are a bounded sample, not complete totals.</p>}<dl className="admin-metrics"><div><dt>Submissions</dt><dd>{totals?.submissions}</dd></div><div><dt>Approvals</dt><dd>{totals?.approvals}</dd></div><div><dt>Reports</dt><dd>{totals?.reports}</dd></div><div><dt>Mean review time</dt><dd>{data.reviewHours===null?'No measurements':`${data.reviewHours.toFixed(1)}h`}</dd></div></dl><section className="procedure-card"><h2>{metric==='submissions'?'Submission':metric==='approvals'?'Approval':'Report'} activity</h2>
    <div className="procedure-actions admin-series" role="group" aria-label="Chart metric">
      {(['submissions','approvals','reports'] as const).map(key=>
        <button key={key} aria-pressed={metric===key} onClick={()=>setMetric(key)}>{key}</button>)}
    </div>
    <p>{peak ? 'Daily peak · '+peak : 'No '+metric+' recorded in this period'} · UTC</p>
    <div className="admin-chart" role="img" aria-label={`Daily ${metric} over ${data.days} days. See Daily counts for exact values.`}>
      {daily.map((row,i)=><span key={row.date} data-selected={index===i}
        onPointerEnter={()=>setDay(i)} onClick={()=>setDay(i)}>
        <i style={{height:(peak ? row[metric]/peak*100 : 0)+'%'}}/>
      </span>)}
    </div>
    {selected && <>
      <div className="admin-chart-dates"><span>{daily[0].date}</span><span>{daily.at(-1)?.date}</span></div>
      <label className="admin-day">Inspect day
        <input type="range" min={0} max={daily.length-1} value={index}
          aria-valuetext={selected.date+' · '+selected[metric]+' '+metric}
          onChange={event=>setDay(Number(event.target.value))}/>
      </label>
      <p><strong>{selected.date}</strong> · {selected.submissions} submissions · {selected.approvals} approvals · {selected.reports} reports</p>
    </>}
    <details><summary>Daily counts</summary><div className="admin-table-scroll admin-limited-scroll"><table><caption>Recorded events by UTC day</caption><thead><tr><th>Date</th><th>Submissions</th><th>Approvals</th><th>Reports</th></tr></thead><tbody>{data.daily.map(row=><tr key={row.date}><th>{row.date}</th><td>{row.submissions}</td><td>{row.approvals}</td><td>{row.reports}</td></tr>)}</tbody></table></div></details></section>{data.insights && <CommunityInsights data={data.insights} days={data.days}/>}<section className="procedure-card"><h2>Published experience coverage</h2><p>Current coverage across all dates, grouped by company key and appearance year.</p>{data.coverage.length>0 && <label>Find company or year<input type="search" value={filter} onChange={event=>setFilter(event.target.value)}/></label>}
    {coverage.length?<div className="admin-table-scroll admin-limited-scroll"><table><caption>Published experiences per company and year</caption><thead><tr><th>Company · year</th><th>Experiences</th></tr></thead><tbody>{coverage.map(row=><tr key={row.label}><th>{row.label}</th><td>{row.count}<meter aria-hidden="true" min={0} max={coveragePeak} value={row.count}/></td></tr>)}</tbody></table></div>:<p>{data.coverage.length?'No matching company or year.':'No published experiences.'}</p>}</section><details><summary>Definitions and freshness</summary><p>{data.definitions}</p><p>{data.reviewCount} measured reviews · checked {adminDate(data.checkedAt)}</p><p>Recruitment statistics are available under Placement Statistics. Active-user and readership tracking are not collected by this dashboard.</p></details></>}</QueryState></section>;
}
