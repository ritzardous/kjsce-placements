// Explicit reviewed identities only. Financial subsidiaries and hiring programmes remain separate.
export const companyGroups = [
  ['jpmc', 'JPMorgan Chase & Co.', 'jp-morgan-chase-co'],
  ['godrej-and-boyce', 'Godrej & Boyce', 'godrej-boyce', 'godrej-and-boyce-ppo'],
  ['browserstack', 'BrowserStack', 'browserstack-software-pvt-ltd'],
  ['greylabs-ai', 'GreyLabs AI', 'greylabs-ai-ahg-technologies-private-limited'],
  ['loylty-rewardz', 'Loylty Rewardz', 'loylty-rewardz-mngt-pvt-ltd'],
  ['ncsi-technologies-india', 'NCSI Technologies (India)', 'ncsi-technologies-india-private-limited'],
  ['interactive-brokers', 'Interactive Brokers', 'interactive-broker'],
  ['nouryon-chemicals', 'Nouryon Chemicals', 'nouryon-chemicals-india-private-limited'],
  ['synergetics-it-services-india', 'Synergetics IT Services India', 'synergetics-information-technology-services-india-pvt-ltd'],
  ['icici-prudential-amc', 'ICICI Prudential AMC', 'icici-prudential-amc-ltd'],
  ['edra-labs', 'EDRA Labs', 'edra-labs-llp'],
  // Maintainer confirmed the 2027 All Home result matches the 2026 employer.
  ['all-home-bharat-platform-pvt-ltd', 'All Home Bharat Platform Pvt. Ltd', 'all-home', 'all-homes', 'all-home-bharat-platform'],
  // Maintainer confirmed these five identities on 14 November 2026.
  ['aptia', 'Aptia', 'aptia-india'],
  ['impactguru', 'ImpactGuru', 'impact-guru-technology-venture'],
  ['ion', 'ION', 'ion-group'],
  ['pravaayu', 'Pravaayu', 'pravaayu-healthcare'],
  ['transbnk-solutions', 'TransBnk Solutions', 'transbnk-solutions-pvt-ltd-tbx'],
  // Maintainer confirmed these cross-batch identities. Placement details remain batch-specific.
  ['framatome', 'Framatome', 'framatome-pvt-ltd'],
  ['iks-health', 'IKS Health', 'iks'],
] as const;
const identities = new Map<string, { key: string; name: string }>();
for (const [key, name, ...aliases] of companyGroups) for (const alias of [key, ...aliases]) identities.set(alias, { key, name });
export function canonicalCompanyKey(key: string) { const normalized = key.replaceAll('_', '-'); return identities.get(normalized)?.key || normalized; }
export function canonicalCompanyName(key: string, name: string) { return identities.get(key.replaceAll('_', '-'))?.name || name; }
export function mergeCompanyDirectory<T extends { key: string; name: string; years: number[] }>(rows: T[]): T[] {
  const merged = new Map<string, T>();
  for (const row of rows) {
    if (!row.key || !row.name || !Array.isArray(row.years)) continue;
    const key = canonicalCompanyKey(row.key), previous = merged.get(key);
    merged.set(key, { ...row, key, name: canonicalCompanyName(key, row.name), years: [...new Set([...(previous?.years || []), ...row.years])].sort() });
  }
  return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// The Oracle family shares a browse page. Employer identities are kept for writes and source records.
export const oracleEmployerGroupName = 'Oracle / Oracle Financial Services Software';
export function companyBrowseKey(key: string) {
  const canonical = canonicalCompanyKey(key);
  return canonical === 'oracle-financial-software-services-ltd' ? 'oracle' : canonical;
}
export function companyBrowseName(key: string, name: string) {
  return companyBrowseKey(key) === 'oracle' ? oracleEmployerGroupName : canonicalCompanyName(key, name);
}
