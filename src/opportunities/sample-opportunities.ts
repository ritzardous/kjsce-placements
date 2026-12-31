import { opportunityDraftSchema, type Opportunity, type OpportunityDraft } from '../../shared/opportunities';

export function sampleOpportunities(now = Date.now()): Opportunity[] {
  const day = 86400000;
  const date = (offset: number) => new Date(now + 19800000 + offset * day).toISOString().slice(0, 10);
  const [year, month] = date(0).split('-').map(Number);
  const batch = Math.max(2026, year + (month >= 7 ? 1 : 0));
  const sourceUrl = 'https://example.com/';
  const entries: OpportunityDraft[] = [
    {
      company: 'Juniper Labs', title: 'Software Engineering Intern', kind: 'Internship', term: 'Summer',
      location: 'Mumbai', workMode: 'Hybrid', graduationYears: [batch + 1], duration: '10 weeks',
      starts: 'May', requirements: ['Basic JavaScript and Git', 'Available for the full 10 weeks'], compensation: '₹25,000 per month', sourcePostedOn: date(-2), deadline: date(4),
      description: 'Help build an internal dashboard and write tests for its API. This sample demonstrates a paid summer internship with a deadline this week.',
      sourceUrl, applyUrl: sourceUrl,
    },
    {
      company: 'Harbour Robotics', title: 'Embedded Systems Intern', kind: 'Internship', term: 'Semester-long',
      location: 'Pune', workMode: 'On-site', graduationYears: [batch, batch + 1], duration: '6 months',
      starts: 'July', requirements: ['Familiarity with C or C++', 'Available to work on-site in Pune'], sourcePostedOn: date(-7), deadline: date(20),
      description: 'Prototype sensor interfaces and help validate firmware on a test bench. This sample shows multiple eligible batches and unlisted compensation.',
      sourceUrl, applyUrl: sourceUrl,
    },
    {
      company: 'Fieldnote Studio', title: 'Product Design Intern', kind: 'Internship', term: 'Other',
      workMode: 'Remote', graduationYears: [], duration: '8 weeks',
      description: 'Turn user feedback into wireframes and test prototypes with a mentor. This sample has no listed deadline or batch restriction in the source.',
      sourceUrl, applyUrl: sourceUrl,
    },
    {
      company: 'Cedar Analytics', title: 'Graduate Data Analyst', kind: 'Job',
      location: 'Bengaluru', workMode: 'Hybrid', graduationYears: [batch - 1, batch],
      compensation: '₹7–9 LPA', sourcePostedOn: date(-5), deadline: date(12),
      description: 'Build reporting views, check data quality and explain findings to stakeholders. This full-time example appears in the Jobs tab.',
      sourceUrl, applyUrl: sourceUrl,
    },
  ];
  return entries.map((draft, index) => ({
    ...opportunityDraftSchema.parse(draft),
    id: 'sample-' + (index + 1),
    state: 'published',
    version: 1,
    updatedAt: now - index * day,
    firstPublishedAt: now - index * day,
  }));
}
