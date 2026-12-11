import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

// The maintainer approved these reviewed snapshots for public indexing.
// A changed snapshot is omitted until its inclusion is reviewed again.
const approvedSnapshots = [
  [2025, '17dd0ba1bd0891a0f25fbc45cc98f8b801f3a6ffdcd3729453f533c1a212d240'],
  [2026, '647bcf9f3d221add6e7e746aefad973182eedf4a67e99bdf494ea1b7b2a545a0'],
  [2027, '85a501c3207d1ec79b0cffbe211ac6ed84996f9049c2ff99c51362b48489a7ee'],
];

export async function approvedPlacementExport() {
  const entries = [];
  for (const [year, approvedHash] of approvedSnapshots) {
    const { placements } = JSON.parse(await readFile(new URL('../data/placements-'+year+'.json', import.meta.url), 'utf8'));
    const hash = createHash('sha256').update(JSON.stringify(placements)).digest('hex');
    if (hash !== approvedHash) {
      console.warn('Public placements omitted for class of '+year+' pending snapshot review.');
      continue;
    }
    const companies = new Map();
    for (const row of placements) {
      const key = row.company.normalized_name;
      if (row.campus === 'Off campus' || key === 'google' || /off.campus/i.test(row.notes ?? '')) continue;
      if (year === 2025 && row.campus !== 'On campus') continue;
      if (!row.candidates.length) continue;
      const entry = companies.get(key) ?? { year, key, company: row.company.name, candidates: [] };
      entry.candidates.push(...row.candidates.map(candidate => candidate.name));
      companies.set(key, entry);
    }
    entries.push(...companies.values());
  }
  return JSON.stringify(entries);
}
