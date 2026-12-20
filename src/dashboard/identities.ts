import type { IconName } from '../ui/AppIcon';

const branchIcons: Record<string, IconName> = {
  COMP: 'code', IT: 'monitor', EXTC: 'signal', ETRX: 'circuit', EXCP: 'chip',
  MECH: 'wrench', 'AI & DS': 'chart', RAI: 'robot', CCE: 'network',
};
export const branchIcon = (name: string): IconName => branchIcons[name] ?? 'branches';

export function companyTypeIcon(name: string): IconName {
  if (name === 'IT') return 'monitor';
  if (/bank|bfsi|financ|fintech|broker/i.test(name)) return 'bank';
  if (/health/i.test(name)) return 'health';
  if (name === 'Core') return 'wrench';
  if (/consult/i.test(name)) return 'briefcase';
  if (/commerce|retail|fmcg/i.test(name)) return 'bookmark';
  if (/education|edtech/i.test(name)) return 'book';
  if (/research/i.test(name)) return 'chip';
  return 'building';
}
