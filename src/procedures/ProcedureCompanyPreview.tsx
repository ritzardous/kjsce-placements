import { announcementMaximum } from '../../shared/company-highest-ctc';
import type { ProcedureCompany } from '../../shared/procedures';
import { CompanyIdentity } from '../dashboard/CompanyIdentity';
import type { CompanyPlacement } from './useCompanyPlacement';
import { readCompanyProfile } from '../../shared/company-profile';
import { CompanyProfileDetails } from './CompanyProfileDetails';
export function ProcedureCompanyPreview({company,placement,role}:{company:ProcedureCompany;placement:CompanyPlacement;role:string}) {
  const records = placement.company?.announcements ?? [];
  const roles = placement.company?.roles ?? [];
  const recordsForRole = (name: string) => records.filter(record =>
    record.roles.includes(name) || record.candidates.some(candidate => candidate.role === name));
  const roleCtc = (name: string) => {
    const values = recordsForRole(name).map(record => announcementMaximum(record, name)).filter(value => value !== null);
    return values.length ? Math.max(...values) : null;
  };
  const selectedCtc = role ? roleCtc(role) : null;
  const showCompanyMaximum = !role || !roles.length ||
    (selectedCtc === null && recordsForRole(role).some(record => announcementMaximum(record) !== null));
  const ctc = showCompanyMaximum ? placement.company?.highestCtc ?? null : selectedCtc;
  const formatCtc = (amount: number) => `₹${amount.toFixed(2)} LPA`;
  const profile = readCompanyProfile(company.profile);
  return <aside className="procedure-company-preview writing-company-context" aria-label="Selected company information">
    <CompanyIdentity companyKey={company.key} name={company.name} profileLogoPath={profile?.logoPath}/>
    <div aria-live="polite">{placement.loading?<p>Loading recorded roles and CTC…</p>:placement.error?<p>Placement details unavailable. You can enter your role below. <button type="button" onClick={placement.retry}>Retry</button></p>:!placement.company&&profile&&(profile.roles.length>0||profile.ctcMinLpa!==undefined)?<CompanyProfileDetails company={company} role={role}/>:<>
      <p><strong>{ctc===null?'CTC not recorded':formatCtc(ctc)}</strong>{placement.year&&<span>{ctc!==null&&` · ${showCompanyMaximum?'highest recorded company CTC':'highest recorded for this role'}`} · Class of {placement.year}</span>}</p>
      {roles.length ? <ul className="writing-company-roles" aria-label="Recorded roles">{roles.map(name => {
        const amount = roleCtc(name);
        return <li key={name}><span>{name}</span>{amount !== null && roles.length > 1 && <span>{formatCtc(amount)}</span>}</li>;
      })}</ul> : <p>No recorded role details. Add your own role below.</p>}
    </>}</div>
  </aside>;
}
