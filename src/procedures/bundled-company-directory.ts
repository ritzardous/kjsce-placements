import type { ProcedureCompany } from '../../shared/procedures';
import snapshot from '../data/company-directory-snapshot.json';
import {companyDirectorySchema} from '../../shared/company-directory';
import { mergeCompanyDirectory } from '../../shared/company-identity';
export const bundledCompanies=mergeCompanyDirectory(companyDirectorySchema.parse(snapshot).companies);

export function writerCompany(company: ProcedureCompany): ProcedureCompany {
  const reviewed = bundledCompanies.find(row => row.key === company.key);
  if (!reviewed?.years.length) return company;
  return {
    ...company,
    name: company.name === company.key ? reviewed.name : company.name,
    years: [...new Set([...company.years, ...reviewed.years])],
  };
}
