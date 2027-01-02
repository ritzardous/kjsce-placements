import { z } from 'zod';

const date = z.iso.date();
const httpsUrl = z.url({ protocol: /^https$/ }).max(1500).refine(value => {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return !url.username && !url.password;
}, 'Use an HTTPS link without embedded credentials.');

export const opportunityDraftSchema = z.object({
  company: z.string().trim().min(1).max(100),
  title: z.string().trim().min(1).max(140),
  companyLogo: z.string().max(11000).regex(/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/).optional(),
  logoKey: z.string().trim().regex(/^[a-z0-9_-]{1,120}$/).optional(),
  kind: z.enum(['Internship', 'Job']),
  term: z.enum(['Summer', 'Semester-long', 'Other']).optional(),
  location: z.string().trim().max(120).optional(),
  workMode: z.enum(['On-site', 'Hybrid', 'Remote']).optional(),
  graduationYears: z.array(z.number().int().min(2025).max(2040)).max(10).default([]),
  duration: z.string().trim().max(80).optional(),
  starts: z.string().trim().max(80).optional(),
  compensation: z.string().trim().max(120).optional(),
  requirements: z.array(z.string().trim().min(1).max(240)).max(10).optional(),
  description: z.string().trim().max(2500).optional(),
  sourceUrl: httpsUrl.optional(),
  applyUrl: httpsUrl,
  sourcePostedOn: date.optional(),
  deadline: date.optional(),
}).strict().refine(value => !value.term || value.kind === 'Internship', {
  path: ['term'], message: 'Only internships have an internship term.',
}).refine(value => !value.deadline || !value.sourcePostedOn || value.deadline >= value.sourcePostedOn, {
  path: ['deadline'], message: 'The deadline must be on or after the source posting date.',
});

export type OpportunityDraft = z.infer<typeof opportunityDraftSchema>;
export type OpportunityState = 'draft' | 'published' | 'archived';
export type Opportunity = OpportunityDraft & {
  id: string;
  state: OpportunityState;
  version: number;
  updatedAt: number;
  firstPublishedAt: number | null;
};

export type OpportunityPreview = Pick<Opportunity,
  'id' | 'company' | 'title' | 'logoKey' | 'companyLogo' | 'kind' | 'term' | 'location' | 'workMode' |
  'graduationYears' | 'deadline' | 'firstPublishedAt' | 'duration' | 'starts' | 'compensation'>;
export type OpportunityDetail = OpportunityPreview & Pick<Opportunity,
  'description' | 'requirements' | 'sourcePostedOn' | 'applyUrl'>;

export function opportunityPreview(row: Opportunity): OpportunityPreview {
  const { id, company, title, logoKey, companyLogo, kind, term, location, workMode, graduationYears, deadline, firstPublishedAt, duration, starts, compensation } = row;
  return { id, company, title, logoKey, companyLogo, kind, term, location, workMode, graduationYears, deadline, firstPublishedAt, duration, starts, compensation };
}

export function opportunityDetail(row: Opportunity): OpportunityDetail {
  const { description, requirements, sourcePostedOn, applyUrl } = row;
  return { ...opportunityPreview(row), description, requirements, sourcePostedOn, applyUrl };
}

export function internshipTags(row: Pick<OpportunityPreview, 'kind' | 'term' | 'title' | 'duration' | 'starts' | 'compensation'>) {
  if (row.kind !== 'Internship') return {};
  const season = [row.title, row.starts, row.duration].filter(Boolean).join(' ');
  const duration = row.duration?.replace(/\bsix\b/gi, '6').replace(/\bfive\b/gi, '5') ?? '';
  const semester = row.term === 'Semester-long' ||
    /\bsemester\b/i.test(duration) ||
    /^(?:[56][\s-]*months?|2[0-6][\s-]*weeks?)\b/i.test(duration.trim());
  const term = semester ? 'Semester-long'
    : row.term === 'Summer' || /\bsummer\b/i.test(season) ? 'Summer'
      : /\bwinter\b/i.test(season) ? 'Winter' : row.term;
  const unpaid = /^(?:unpaid\b|no stipend\b|voluntary\b)/i.test(row.compensation?.trim() ?? '');
  const recommendation = term === 'Semester-long' ? 'Final year'
    : term === 'Summer' || term === 'Winter' ? 'Third year'
      : unpaid ? 'First or second year' : undefined;
  return { term, unpaid, recommendation };
}

export function deadlinePassed(deadline: string | undefined, now = Date.now()) {
  return Boolean(deadline && now >= Date.parse(deadline + 'T18:30:00.000Z'));
}

export function recheckOpportunity(row: Opportunity, now = Date.now()) {
  return row.state === 'published' && (deadlinePassed(row.deadline, now) ||
    !row.deadline && now - row.updatedAt >= 7 * 86400000);
}
