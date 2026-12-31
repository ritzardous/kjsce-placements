import assert from 'node:assert/strict';
import test from 'node:test';
import { initialProcedureDraft, type ProcedurePost } from '../../shared/procedures';
import type { Statistics } from '../../shared/statistics';
import { searchGlobalIndex, shouldSkipRemotePostSearch } from '../../src/search/global-search';

function makeStats(
  year: number,
  companies: Statistics['companies'],
  candidates: Statistics['candidates'],
): Statistics {
  return {
    batch: { year, registeredStudents: null, registrationSource: 'TPO', degreeScope: 'UG' },
    summary: {
      announcements: companies.length,
      selections: candidates.length,
      reportedHires: candidates.length,
      uniqueStudents: candidates.length,
      multiSelectedStudents: 0,
      companies: companies.length,
      highestCtc: null,
      avgCtc: null,
      medianCtc: null,
      ctcCoverage: 0,
      reportedCounter: null,
      placementRate: null,
      notConfirmedPlaced: null,
      firstDate: null,
      latestDate: null,
      multiBranchCompanies: 0,
      techCompanies: 0,
    },
    candidates,
    roles: [],
    types: [],
    branchRanking: [],
    months: [],
    histogram: [],
    companies,
    branches: [],
    timeline: [],
  };
}

const batches = [
  {
    year: 2027,
    statistics: makeStats(
      2027,
      [
        { key: 'deloitte-india', name: 'Deloitte India', type: 'Consulting', announcements: [], totalHired: 5, highestCtc: 9, roles: ['Analyst'], branches: ['IT'], firstDate: '2026-09-01', lastDate: '2026-09-01' },
      ],
      [
        { name: 'Riya Sharma', roll: '16010123011', branch: 'IT', role: 'Analyst', company: 'Deloitte India', companyKey: 'deloitte-india', companyType: 'Consulting', ctc: 9, ctcText: '9 LPA', date: '2026-09-01', placementId: 'p1' },
      ],
    ),
  },
  {
    year: 2026,
    statistics: makeStats(
      2026,
      [
        { key: 'deloitte-india', name: 'Deloitte India', type: 'Consulting', announcements: [], totalHired: 8, highestCtc: 10, roles: ['Software Engineer'], branches: ['COMPS'], firstDate: '2025-09-01', lastDate: '2025-09-01' },
        { key: 'barclays', name: 'Barclays', type: 'FinTech', announcements: [], totalHired: 4, highestCtc: 14, roles: ['Backend Intern'], branches: ['COMPS'], firstDate: '2025-10-01', lastDate: '2025-10-01' },
      ],
      [
        { name: 'Aarav Patel', roll: '16010122044', branch: 'COMPS', role: 'Backend Intern', company: 'Barclays', companyKey: 'barclays', companyType: 'FinTech', ctc: 14, ctcText: '14 LPA', date: '2025-10-01', placementId: 'p2' },
      ],
    ),
  },
  {
    year: 2025,
    statistics: makeStats(
      2025,
      [
        { key: 'morgan-stanley', name: 'Morgan Stanley', type: 'FinTech', announcements: [], totalHired: 3, highestCtc: 22, roles: ['Technology Analyst'], branches: ['COMPS'], firstDate: '2024-09-01', lastDate: '2024-09-01' },
      ],
      [
        { name: 'Kabir Mehta', roll: '16010121099', branch: 'COMPS', role: 'Technology Analyst', company: 'Morgan Stanley', companyKey: 'morgan-stanley', companyType: 'FinTech', ctc: 22, ctcText: '22 LPA', date: '2024-09-01', placementId: 'p3' },
      ],
    ),
  },
];

const expCompanies = [
  { id: 'amal-it-solutions', companyKey: 'amal-it-solutions', companyName: 'Amal IT Solutions', count: 1 },
  { id: 'deloitte-india', companyKey: 'deloitte-india', companyName: 'Deloitte India', count: 2 },
];

const expPosts: ProcedurePost[] = [
  {
    ...initialProcedureDraft(),
    id: 'post-amal-1',
    companyKey: 'amal-it-solutions',
    companyName: 'Amal IT Solutions',
    title: 'Amal IT Solutions SDE Intern experience',
    role: 'Software Developer - Intern',
    appearanceYear: 2026,
    authorUid: 'u1',
    authorName: 'Student',
    published: true,
    publishedAt: 100,
    score: 1,
    upvotes: 1,
    downvotes: 0,
    revision: 1,
  },
];

test('global search separates companies per year and attaches clickable experience links on the latest row', () => {
  const results = searchGlobalIndex('Deloitte', batches, expCompanies, expPosts);
  const deloitteRows = results.companies.filter(row => row.key === 'deloitte-india');
  assert.equal(deloitteRows.length, 2);
  assert.equal(deloitteRows[0]?.year, 2027);
  assert.equal(deloitteRows[0]?.totalHired, 5);
  assert.equal(deloitteRows[0]?.highestCtc, 9);
  assert.equal(deloitteRows[0]?.experienceCount, 2);
  assert.equal(deloitteRows[0]?.showExperienceLink, true);
  assert.equal(deloitteRows[0]?.href, '#2027/company/deloitte-india');
  assert.equal(deloitteRows[0]?.experienceHref, '#procedures/company?company=deloitte-india');
  assert.equal(deloitteRows[1]?.year, 2026);
  assert.equal(deloitteRows[1]?.totalHired, 8);
  assert.equal(deloitteRows[1]?.highestCtc, 10);
  assert.equal(deloitteRows[1]?.showExperienceLink, false);
  assert.equal(deloitteRows[1]?.href, '#company/deloitte-india');
});

test('global search finds experience-only companies and writing blogs absent from placement datasets', () => {
  const results = searchGlobalIndex('Amal IT', batches, expCompanies, expPosts);
  assert.equal(results.companies[0]?.key, 'amal-it-solutions');
  assert.equal(results.companies[0]?.experienceOnly, true);
  assert.equal(results.companies[0]?.href, '#procedures/company?company=amal-it-solutions');
  assert.equal(results.experiences[0]?.id, 'post-amal-1');
  assert.equal(results.experiences[0]?.href, '#procedures/post-amal-1');
});

test('global search prioritizes students for roll numbers and names across all 3 years and links to company page', () => {
  const byRoll = searchGlobalIndex('16010121099', batches, expCompanies, expPosts);
  assert.equal(byRoll.sectionOrder[0], 'candidates');
  assert.equal(byRoll.candidates[0]?.name, 'Kabir Mehta');
  assert.equal(byRoll.candidates[0]?.year, 2025);
  assert.equal(byRoll.candidates[0]?.href, '#2025/company/morgan-stanley');

  const byName = searchGlobalIndex('Aarav Patel', batches, expCompanies, expPosts);
  assert.equal(byName.sectionOrder[0], 'candidates');
  assert.equal(byName.candidates[0]?.roll, '16010122044');
  assert.equal(byName.candidates[0]?.href, '#company/barclays');
});

test('global search skips remote Firestore blog scans for roll numbers, short text and student-only queries', () => {
  assert.equal(shouldSkipRemotePostSearch('de', batches, expCompanies), true);
  assert.equal(shouldSkipRemotePostSearch('16010423080', batches, expCompanies), true);
  assert.equal(shouldSkipRemotePostSearch('Aarav Patel', batches, expCompanies), true);
  assert.equal(shouldSkipRemotePostSearch('Amal IT', batches, expCompanies), false);
  assert.equal(shouldSkipRemotePostSearch('Deloitte', batches, expCompanies), false);
  assert.equal(shouldSkipRemotePostSearch('Backend Intern', batches, expCompanies), false);
});

test('global search matches roles across placement data with company logos and experience posts', () => {
  const results = searchGlobalIndex('Backend Intern', batches, expCompanies, expPosts);
  assert.equal(results.sectionOrder[0], 'roles');
  assert.equal(results.roles[0]?.role, 'Backend Intern');
  assert.equal(results.roles[0]?.primaryYear, 2026);
  assert.equal(results.roles[0]?.companyItems[0]?.key, 'barclays');
  assert.equal(results.candidates[0]?.name, 'Aarav Patel');
});

test('both 2025 Oracle employer names lead to the same company search result', () => {
  const [template] = batches[0].statistics.companies;
  const rows = [
    { ...template, key: 'oracle', name: 'Oracle' },
    { ...template, key: 'oracle-financial-software-services-ltd', name: 'Oracle Financial Software Services Ltd.' },
  ];
  for (const query of ['Oracle', 'Oracle Financial Services Software']) {
    const results = searchGlobalIndex(query, [{ year: 2025, statistics: makeStats(2025, rows, []) }], [], []);
    assert.deepEqual(results.companies.map(company => company.href), ['#2025/company/oracle']);
    assert.equal(results.companies[0].name, 'Oracle / Oracle Financial Services Software');
  }
});
