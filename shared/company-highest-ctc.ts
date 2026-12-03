import type { Announcement } from './dataset.js';
import type { Company } from './statistics.js';

// Match the complete reviewed header so unrelated amounts (stipends, bonuses,
// multi-year totals) cannot become annual CTC. Empty role names mean unassigned.
const reviewedBands = new Map<string, [string, number][]>([
  ['05.00 LPA / 06.00 LPA (multiple CTC bands)', [['', 5], ['', 6]]],
  ['Pime - 9.00 LPA Digital 7.09 LPA', [['Prime', 9], ['Digital', 7.09]]],
  ['DSSI - 6 LPA / CRC-CST - 5 LPA', [
    ['Tech Transformation - DSSI', 6],
    ['Cyber Risk & Compliance / Cyber Security & Technology', 5],
  ]],
  ['A&A - 6.71 LPA / Other - 7.6 LPA', [['', 6.71], ['', 7.6]]],
]);

export function announcementMaximum(record: Announcement, role?: string): number | null {
  const { ctc_value_lpa, ctc_text } = record.compensation;
  if (ctc_value_lpa !== null) return ctc_value_lpa;
  const bands = reviewedBands.get(ctc_text ?? '');
  if (!bands) return null;
  if (role) return bands.find(([name]) => name === role)?.[1] ?? null;
  return Math.max(...bands.map(([, value]) => value));
}

export function companyHighestCtc(company: Company): number | null {
  let highest = company.highestCtc;
  for (const record of company.announcements) {
    const value = announcementMaximum(record);
    if (value !== null && (highest === null || value > highest)) highest = value;
  }
  return highest;
}
