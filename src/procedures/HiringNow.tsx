import { readCompanyProfile } from '../../shared/company-profile';
import { useCompanyExperienceSummaries } from './useCompanyExperiences';
import { companyBrowseKey, companyBrowseName } from '../../shared/company-identity';
import { compareHiringCompanies, readCompanyHiring } from '../../shared/company-hiring';
import {readConservation} from '../lib/read-conservation';
import type { ProcedureCompany } from '../../shared/procedures';
import { CompanyLogo } from '../dashboard/CompanyIdentity';
import { AppIcon } from '../ui/AppIcon';
import { useCompanies } from './useCompanyDirectory';
import '../styles/hiring-now.css';

export function hiringCompanies(companies: ProcedureCompany[]) {
  return companies.filter(company=>!readConservation||company.hiring!==undefined).map(company => ({ ...company, hiring: readCompanyHiring(company.key, company.hiring) }))
    .filter(company => company.hiring.status !== 'none')
    .sort(compareHiringCompanies);
}
// Keep the underlying hiring records separate for the admin editor.
function featuredCompanyPages(companies: ProcedureCompany[]) {
  const pages = new Map<string, ReturnType<typeof hiringCompanies>[number]>();
  for (const company of hiringCompanies(companies)) {
    const key = companyBrowseKey(company.key);
    if (!pages.has(key)) pages.set(key, { ...company, key, name: companyBrowseName(key, company.name) });
  }
  return [...pages.values()];
}

export function HiringNow({ companies }: { companies: ProcedureCompany[] }) {
  const featured = featuredCompanyPages(companies);
  const { summaries } = useCompanyExperienceSummaries(featured.length > 0);
  if (!featured.length) return null;
  return <section className="hiring-now" aria-labelledby="hiring-now-title">
    <header className="hiring-now-heading"><span className="hiring-cohort">Class of 2027 · In focus</span><h2 id="hiring-now-title"><em>A head start.</em></h2></header>
    <div className="hiring-now-grid">{featured.map((company, index) => <a className={`hiring-company hiring-company-${company.hiring.status}`} key={company.key} href={`#procedures/company?company=${encodeURIComponent(company.key)}`}>
      <span className="hiring-company-index" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span><CompanyLogo companyKey={company.key} name={company.name} profileLogoPath={readCompanyProfile(company.profile)?.logoPath} communityLogo={summaries.get(company.key)?.companyLogo}/>
      <div className="hiring-company-copy"><h3>{company.name}</h3><span className={`hiring-state hiring-state-${company.hiring.status}`}>{company.hiring.status === 'ongoing' ? 'Ongoing' : 'Upcoming'}</span></div><AppIcon name="arrow"/>
    </a>)}</div>
    <p className="hiring-curation">Selected by the team. Check official college announcements for dates and eligibility.</p>
  </section>;
}

export function HomeExperienceCard() {
  const { companies } = useCompanies();
  const featured = featuredCompanyPages(companies);
  const { summaries } = useCompanyExperienceSummaries(featured.length > 0);
  return <a className="community-entry home-community-link home-card" href="#procedures" aria-labelledby="home-community-title">
    <div><h2 id="home-community-title">Company Procedures</h2><p className="home-experience-copy">The next rounds feel different when someone’s been there.</p>
      {featured.length > 0 && <div className="home-hiring-preview"><span className="home-hiring-label">In focus for ’27</span><span className="home-hiring-companies">{featured.slice(0, 4).map(company => <span key={company.key}><CompanyLogo companyKey={company.key} name={company.name} profileLogoPath={readCompanyProfile(company.profile)?.logoPath} communityLogo={summaries.get(company.key)?.companyLogo}/>{company.name}</span>)}{featured.length > 4 && <span>+{featured.length - 4}</span>}</span></div>}
    </div><span className="portal-link">Explore experiences <AppIcon name="arrow"/></span>
  </a>;
}
