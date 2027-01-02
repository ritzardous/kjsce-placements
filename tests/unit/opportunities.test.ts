import assert from 'node:assert/strict';
import test from 'node:test';
import { deadlinePassed, internshipTags, opportunityDetail, opportunityDraftSchema, opportunityPreview, recheckOpportunity, type Opportunity } from '../../shared/opportunities';
import { safeEventParameters } from '../../src/lib/analytics-events';

const draft = {
  company: 'Sample Company',
  title: 'Summer intern',
  kind: 'Internship',
  term: 'Summer',
  description: 'A curated opportunity.',
  sourceUrl: 'https://example.com/post',
  applyUrl: 'https://example.com/apply',
};

test('opportunities accept curated links and reject unsafe input or server fields', () => {
  assert.equal(opportunityDraftSchema.safeParse(draft).success, true);
  assert.equal(opportunityDraftSchema.safeParse({
    company: draft.company, title: draft.title, kind: draft.kind, applyUrl: draft.applyUrl,
  }).success, true);
  assert.equal(opportunityDraftSchema.safeParse({ ...draft, companyLogo: 'https://example.com/unsafe-inline.svg' }).success, false);
  for (const patch of [
    { applyUrl: 'not-a-link' },
    { applyUrl: 'javascript:alert(1)' },
    { applyUrl: 'https://user:password@example.com' },
    { publishedAt: 42 },
    { kind: 'Job' },
    { sourcePostedOn: '2027-02-02', deadline: '2027-02-01' },
  ]) assert.equal(opportunityDraftSchema.safeParse({ ...draft, ...patch }).success, false);
});

test('deadlines expire at the end of the stated date in India', () => {
  assert.equal(deadlinePassed('2027-01-21', Date.parse('2027-01-21T18:29:59Z')), false);
  assert.equal(deadlinePassed('2027-01-21', Date.parse('2027-01-21T18:30:00Z')), true);
  assert.equal(deadlinePassed(undefined), false);
  const listing: Opportunity = {
    ...opportunityDraftSchema.parse(draft), id: 'sample',
    updatedAt: 0, firstPublishedAt: 0, state: 'published', version: 1,
  };
  assert.equal(recheckOpportunity(listing, 7 * 86400000 - 1), false);
  assert.equal(recheckOpportunity(listing, 7 * 86400000), true);
  assert.equal(recheckOpportunity({ ...listing, state: 'archived' }, 7 * 86400000), false);
});

test('application telemetry carries listing ID and type without external URL or email', () => {
  const id = '89ea5c56-ecf4-4cab-8817-9604c69f93aa';
  assert.deepEqual(safeEventParameters('opportunity_apply_click', {
    opportunity_id: id, opportunity_type: 'Internship', url: 'https://example.com/apply', email: 'sample@example.com',
  }), { opportunity_id: id, opportunity_type: 'Internship' });
  assert.deepEqual(safeEventParameters('opportunity_apply_click', { opportunity_id: 'sample@example.com' }), {});
});

test('student previews omit application and source URLs and details reveal only the application URL', () => {
  const row: Opportunity = {
    ...opportunityDraftSchema.parse(draft),
    duration: '10 weeks', compensation: '₹20,000 per month',
    id: 'sample', state: 'published', version: 1, updatedAt: 10, firstPublishedAt: 10,
  };
  const preview = opportunityPreview(row);
  const detail = opportunityDetail(row);
  assert.equal(preview.title, draft.title);
  assert.equal(preview.duration, row.duration);
  assert.equal(preview.compensation, row.compensation);
  assert.equal('applyUrl' in preview, false);
  assert.equal('description' in preview, false);
  assert.equal('sourceUrl' in preview, false);
  assert.equal('sourceUrl' in detail, false);
  assert.equal(detail.applyUrl, draft.applyUrl);
  assert.equal(detail.description, draft.description);
});

test('internship tags infer semester length and season before unpaid recommendations', () => {
  const internship = { kind: 'Internship', title: 'Engineering Intern' } as const;
  for (const duration of ['6 months', 'Six-month internship', '24 weeks']) {
    assert.deepEqual(internshipTags({ ...internship, term: 'Other', duration }), {
      term: 'Semester-long', unpaid: false, recommendation: 'Final year',
    });
  }
  assert.equal(internshipTags({ ...internship, title: 'Winter engineering intern', compensation: 'Unpaid' }).recommendation, 'Third year');
  assert.equal(internshipTags({ ...internship, term: 'Summer' }).recommendation, 'Third year');
  assert.equal(internshipTags({ ...internship, duration: '6 weeks', compensation: 'Unpaid' }).recommendation, 'First or second year');
  assert.equal(internshipTags({ ...internship, compensation: 'Not disclosed' }).recommendation, undefined);
  assert.deepEqual(internshipTags({ ...internship, kind: 'Job', duration: '6 months' }), {});
});
