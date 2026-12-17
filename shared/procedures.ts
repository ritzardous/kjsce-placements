import { canonicalCompanyKey } from './company-identity.js';
import type { CompanyProfile } from './company-profile.js';
import type { CompanyHiring } from './company-hiring.js';
import { hasHiddenIdentityText, hasHiddenText, hiddenTextMessage } from './text-safety.js';
import { z } from 'zod';

export const procedureStarter = `## Rounds I appeared for
<!-- List the stages you personally experienced. -->

## Questions and experience
<!-- What happened? Mention the test/interview format. -->

## Preparation tips
<!-- What helped, and what would you do differently? -->
`;
export const createCompanySchema = z.object({
  name: z.string().trim().min(2).max(100).regex(/^[^<>\x00-\x1f\x7f]+$/, 'Use a plain company name.').refine(name=>!hasHiddenIdentityText(name),'Remove hidden characters from the company name.').refine(name=>/[\p{L}\p{N}]/u.test(name),'Enter a company name.'),
}).strict();

export const employmentTypes = ['Full-time', 'Internship'] as const;
const companyProposalSchema = createCompanySchema.extend({
  employmentType: z.enum(employmentTypes).optional(),
  compensation: z.number().min(0).max(100_000_000).optional(),
  // Older drafts can still be opened. Company logos now come from moderation.
  logo: z.unknown().optional(),
}).transform(({ logo: _legacyLogo, ...proposal }) => proposal);
export type CompanyProposal = z.infer<typeof companyProposalSchema>;

export const procedureDraftSchema = z.object({
  title: z.string().trim().max(120).regex(/^[^<>\x00-\x1f\x7f]*$/, 'Use a plain title without < or >.').refine(value=>!hasHiddenText(value),hiddenTextMessage).default(''),
  summary: z.string().trim().max(320).refine(val=>!/<[a-zA-Z\/!]/i.test(val),'HTML tags are not allowed in the summary.').refine(value=>!hasHiddenText(value),hiddenTextMessage).default(''),
  rounds: z.array(z.enum(['Aptitude', 'Coding', 'Technical interview', 'HR', 'Group discussion', 'Assignment', 'Other'])).max(7).refine(values=>new Set(values).size===values.length,'Choose each round once.').default([]),
  companyKey: z.string().trim().max(100).regex(/^[a-zA-Z0-9_-]*$/, 'Choose a valid company.').transform(canonicalCompanyKey),
  companyProposal: companyProposalSchema.optional(),
  appearanceYear: z.number().int().min(2000).max(new Date().getFullYear() + 1).nullable(),
  graduationYear: z.number().int().min(2000).max(2100).nullable(),
  coverage: z.enum(['Full', 'Partial', 'Not specified']),
  campus: z.enum(['On campus', 'Off campus']).optional(),
  outcome: z.enum(['Selected', 'Not selected', 'Result pending', 'Not specified']),
  role: z.string().trim().max(100).regex(/^[^<>\x00-\x1f\x7f]*$/, 'Use a plain role name without < or >.').refine(name=>!hasHiddenIdentityText(name),'Remove hidden characters from the role.'),
  attribution: z.enum(['anonymous', 'name', 'custom']),
  customName: z.string().trim().max(60).regex(/^[^<>\x00-\x1f\x7f]*$/, 'Use a plain name without < or >.').refine(name=>!hasHiddenIdentityText(name),'Remove hidden characters from the name.').default(''),
  body: z.string().max(20_000),
}).strict().refine(draft=>Object.values(draft).every(value=>typeof value!=='string'||!hasHiddenText(value)),{message:'Remove hidden control characters from your writing.',path:['body']})
  .refine(draft => !draft.companyKey || !draft.companyProposal, { message: 'Choose one company for this experience.', path: ['companyKey'] })
  .refine(draft => draft.companyProposal?.compensation === undefined || (draft.outcome === 'Selected' && Boolean(draft.companyProposal.employmentType)), { message: 'Choose an employment type and a selected outcome to share compensation.', path: ['companyProposal'] });
export type ProcedureDraft = z.infer<typeof procedureDraftSchema>;
export const submissionSchema = procedureDraftSchema
  .refine(d => Boolean(d.companyKey || d.companyProposal), {message:'Choose or add a company.',path:['companyKey']})
  .refine(d => !d.companyProposal || Boolean(d.companyProposal.employmentType), {message:'Choose full-time or internship.',path:['companyProposal']})
  .refine(d => !d.companyProposal || d.outcome !== 'Not specified', {message:'Choose your selection outcome.',path:['outcome']})
  .refine(d => Boolean(d.campus), {message:'Choose a recruitment route.',path:['campus']}).refine(d => d.graduationYear !== null, {message:'Enter your graduation batch year.',path:['graduationYear']}).refine(d => d.role.trim().length > 0, {message:'Choose a company role or enter your own.',path:['role']}).refine(d => meaningfulBody(d.body).length >= 60, {message:'Write at least 60 characters about your experience beyond the starter headings.',path:['body']}).refine(d => d.attribution !== 'custom' || d.customName.length > 0, {message:'Enter the public name you want readers to see.',path:['customName']});
export function meaningfulBody(body: string) { return body.replace(/<!--[\s\S]*?-->/g, '').replace(/^#{1,6}.*$/gm, '').replace(/\s+/g, ' ').trim(); }
export type ProcedureStatus = 'draft' | 'pending' | 'approved' | 'changes_requested' | 'rejected';
export type ProcedureCompany = { key: string; name: string; years: number[]; profile?:CompanyProfile; hiring?:CompanyHiring };
export type ProcedureSubmission = { id: string; ownerUid: string; draft: ProcedureDraft; draftVersion: number; revision: number; status: ProcedureStatus; feedback: string; updatedAt: number; companyName?: string; hasPublished?: boolean };
export type ProcedurePost = Omit<ProcedureDraft, 'companyProposal'> & Pick<CompanyProposal, 'employmentType' | 'compensation'> & { companyLogo?: string; id: string; companyName: string; authorName: string; authorUid: string; revision: number; published: boolean; publishedAt: number; score: number; upvotes: number; downvotes: number };
export const statusLabels: Record<ProcedureStatus, string> = { draft: 'Draft', pending: 'Pending approval', approved: 'Approved', changes_requested: 'Changes requested', rejected: 'Rejected' };
export function initialProcedureDraft(): ProcedureDraft { return { title: '', summary: '', rounds: [], companyKey: '', appearanceYear: null, graduationYear: null, coverage: 'Not specified', outcome: 'Not specified', role: '', attribution: 'anonymous', customName: '', body: procedureStarter }; }

export const roundOptions = ['Aptitude', 'Coding', 'Technical interview', 'HR', 'Group discussion', 'Assignment', 'Other'] as const;
export const oneRoundStarter = '## The round I attended\n\n## Questions and format\n\n## What helped me prepare\n';
export function postTitle(post: Partial<ProcedurePost>) { return post.title || `${post.companyName || 'Company'} experience${post.appearanceYear ? ' · '+post.appearanceYear : ''}`; }
export function readingMinutes(body: string) { return Math.max(1, Math.ceil(meaningfulBody(body).split(/\s+/).length / 200)); }

export function experienceCompensation({ employmentType, compensation }: Pick<CompanyProposal, 'employmentType' | 'compensation'>) {
  if (compensation === undefined || !employmentType) return;
  return `₹${compensation.toLocaleString('en-IN', { maximumFractionDigits: 2 })}${employmentType === 'Internship' ? '/month stipend' : ' LPA package'} (self-reported)`;
}
