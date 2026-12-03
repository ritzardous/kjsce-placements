import type { Company } from './statistics.js';

// These reviewed announcements explicitly attach an annual LPA amount to each band.
export function companyHighestCtc(company: Company): number | null {
  let highest = company.highestCtc;
  for (const announcement of company.announcements) {
    if (!['Y27-0018', 'Y27-0019'].includes(announcement.placement_id)) continue;
    const bands = announcement.compensation.ctc_text?.split('/');
    if (!bands?.length) continue;
    const amounts = bands.map(band => band.match(/^[^/]+?\s+-\s+(\d+(?:\.\d+)?)\s+LPA\s*$/i)?.[1]);
    if (amounts.every(amount => amount !== undefined)) {
      highest = Math.max(highest ?? 0, ...amounts.map(Number));
    }
  }
  return highest;
}
