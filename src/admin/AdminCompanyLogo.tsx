import { SaveMotion } from '../ui/SaveMotion';
import {useState} from 'react';
import {AnnouncementCompanyMatch,type CompanyMatch} from './AnnouncementCompanyMatch';
import {compressLogo} from '../lib/compress-logo';
import {CompanyLogo,PublicationLogos,PublicationLogoOverrides} from '../dashboard/CompanyIdentity';
import {canonicalCompanyKey} from '../../shared/company-identity';
import {procedureError} from '../procedures/procedures-api';
import {adminCall} from './admin-api';
import {useCompanies} from '../procedures/useCompanyDirectory';

export function AdminCompanyLogo() {
  const directory=useCompanies();
  const [company,setCompany]=useState<CompanyMatch|null>(null);
  const [logo,setLogo]=useState('');
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const [error,setError]=useState('');
  const [saved,setSaved]=useState('');
  async function save() {
    if(!company||!logo||busy)return;
    const experience=company.scope==='experiences';
    setBusy(true);setError('');setStatus(experience?'Saving the experience logo…':'Preparing and publishing all three batches…');
    try {
      await adminCall('replaceCompanyLogo',{company:company.key,logo,scope:company.scope},120000);
      setSaved(logo);setLogo('');setStatus(experience?'Logo saved for published company experiences.':'Logo saved across Classes of 2025, 2026 and 2027.');
    } catch(cause){setStatus('');setError(procedureError(cause));}
    finally{setBusy(false);}
  }
  return <form className="announcement-import-form" onSubmit={event=>{event.preventDefault();void save();}}>
    <AnnouncementCompanyMatch name="" searchOnly directory={directory} year={2027} selected={company} disabled={busy} onSelect={match=>{
      setCompany(match);setLogo('');setSaved('');setStatus('');setError('');
    }}/>
    {company&&<>
      <div className="announcement-logo-preview">
        <PublicationLogos.Provider value={{[canonicalCompanyKey(company.key)]:company.logo}}>
        <PublicationLogoOverrides.Provider value={{[canonicalCompanyKey(company.key)]:saved||company.override}}>
          <CompanyLogo companyKey={company.key} name={company.name} size="large"/>
        </PublicationLogoOverrides.Provider>
        </PublicationLogos.Provider>
        <span>{saved?'Saved logo':company.scope==='experiences'?'Company mark':'Current logo'}</span>
      </div>
      <label>New logo<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={async event=>{
        const input=event.currentTarget,file=input.files?.[0];if(!file)return;
        setBusy(true);setError('');setLogo('');setStatus('');
        try{setLogo(await compressLogo(file));}catch(cause){setError(procedureError(cause));}
        finally{input.value='';setBusy(false);}
      }}/></label>
      {logo&&<div className="announcement-logo-preview"><img src={logo} width={64} height={64} alt="New company logo preview"/><span>New logo preview</span></div>}
      <button className="action-button" disabled={busy||!logo}><SaveMotion phase={busy && status ? 'saving' : 'idle'} /> {busy && status ? 'Saving…' : 'Save company logo'}</button>
    </>}
    {status&&<p role="status">{!busy && <><SaveMotion phase="saved" /> </>}{status}</p>}
    {error&&<p role="alert"><SaveMotion phase="error" /> {error}</p>}
  </form>;
}
