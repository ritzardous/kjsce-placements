import {useEffect,useState} from 'react';
import {visibleYears} from '../app/routing';
import {loadDashboard} from '../dashboard/repository';
import {canonicalCompanyKey} from '../../shared/company-identity';
import {companyMatchScore} from '../../shared/search';

export type CompanyMatch = {key:string;name:string;years:number[];logo?:string;override?:string};

export function AnnouncementCompanyMatch({name,year,selected,onSelect,disabled,searchOnly=false}:{
  name:string;year:number;selected:CompanyMatch|null;onSelect:(match:CompanyMatch|null)=>void;disabled:boolean;searchOnly?:boolean;
}) {
  const [rows,setRows]=useState<CompanyMatch[]>();
  const [failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const [query,setQuery]=useState('');
  useEffect(()=>{
    if(!name&&!searchOnly)return;
    let active=true;
    setRows(undefined);
    setFailed(false);
    const ordered=[year,...visibleYears.filter(value=>value!==year)];
    void Promise.allSettled(ordered.map(loadYear=>loadDashboard(loadYear))).then(results=>{
      if(!active)return;
      const groups=new Map<string,CompanyMatch>();
      for(const result of results){
        if(result.status!=='fulfilled')continue;
        const {batch,companies}=result.value.statistics;
        const logos=result.value.metadata.company_logos as Record<string,unknown>|undefined;
        for(const company of companies){
          const key=canonicalCompanyKey(company.key);
          const value=logos && Object.hasOwn(logos,key) ? logos[key] : undefined;
          const logo=typeof value==='string'&&value.length<=11000&&/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)?value:undefined;
          const overrides=result.value.metadata.company_logo_overrides as Record<string,unknown>|undefined;
          const override=typeof overrides?.[key]==='string'?overrides[key]:undefined;
          const current=groups.get(key);
          if(current){if(!current.years.includes(batch.year))current.years.push(batch.year);current.logo??=override??logo;current.override??=override;}
          else groups.set(key,{key:company.key,name:company.name,years:[batch.year],logo:override??logo,override});
        }
      }
      setRows([...groups.values()]);
      setFailed(results.some(result=>result.status==='rejected'));
    });
    return ()=>{active=false;};
  },[Boolean(name),year,attempt,searchOnly]);

  if(!name&&!searchOnly)return null;
  const search=query.trim()||name;
  const matches=rows?.map(row=>({row,score:companyMatchScore({key:row.key,name:row.name},search)}))
    .filter(match=>match.score>0).sort((a,b)=>b.score-a.score).slice(0,5)??[];
  return <fieldset className="announcement-logo">
    <legend>Match an existing company</legend>
    {selected ? <div className="announcement-logo-preview">
      <strong>{selected.name}</strong><span>{selected.years.join(', ')}</span>
      <button type="button" disabled={disabled} onClick={()=>onSelect(null)}>Clear match</button>
    </div> : <>
      <label>Search company name<input type="search" value={query} placeholder={name||"Company name"} disabled={disabled} onChange={event=>setQuery(event.target.value)}/></label>
      {!rows ? <p role="status">Checking published batches…</p> : !search ? <p>Enter a company name to search all batches.</p> : matches.length ? <ul className="admin-record-list">{matches.map(({row})=>
        <li key={row.key}><button type="button" disabled={disabled} onClick={()=>onSelect(row)}><strong>{row.name}</strong><span>Use this company · {row.years.join(', ')}</span></button></li>
      )}</ul> : <p role="status">No matching companies found.</p>}
      {failed && <p role="status">Some batches could not be checked. <button type="button" disabled={disabled} onClick={()=>setAttempt(value=>value+1)}>Retry</button></p>}
      {!searchOnly&&<p>Choose a match only if it is the same company. Otherwise, continue with the company from the announcement.</p>}
    </>}
  </fieldset>;
}
