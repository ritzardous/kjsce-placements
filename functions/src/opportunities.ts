import type { Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';
import { opportunityDraftSchema, opportunityPreview, opportunityDetail, deadlinePassed, type Opportunity } from '../../shared/opportunities.js';
import type { Actor } from './service.js';
import { validAnnouncementLogo } from './company-logo.js';
import { audit, parse, requireValue, writeAudit } from './admin-common.js';

const collection = 'opportunities';
const cursorSchema = z.object({ id: z.string().uuid(), date: z.number().nonnegative() }).strict();
const listSchema = z.object({ cursor: cursorSchema.optional() }).strict();
const identity = { id: z.string().uuid(), version: z.number().int().min(1) };
const changeSchema = z.discriminatedUnion('operation', [
  z.object({ operation: z.literal('create'), id: z.string().uuid(), draft: opportunityDraftSchema }).strict(),
  z.object({ operation: z.literal('edit'), ...identity, draft: opportunityDraftSchema }).strict(),
  z.object({ operation: z.enum(['publish', 'archive', 'recheck', 'delete']), ...identity }).strict(),
]);

export async function listOpportunities(db: Firestore, input: unknown, admin = false) {
  const { cursor } = parse(listSchema, input);
  const field = admin ? 'updatedAt' : 'feedPublishedAt';
  const base = db.collection(collection);
  let query = (admin ? base : base.where(field, '>', 0)).orderBy(field, 'desc').orderBy('__name__', 'desc');
  if (cursor) query = query.startAfter(cursor.date, cursor.id);
  const result = await query.limit(31).get();
  const page = result.docs.slice(0, 30);
  const rows = page.map(doc => {
    const { feedPublishedAt: _, ...data } = doc.data();
    return { ...data, id: doc.id } as Opportunity;
  }).filter(row => admin || row.state === 'published' && !deadlinePassed(row.deadline));
  const last = page.at(-1);
  return { rows: admin ? rows : rows.map(opportunityPreview), next: result.size > 30 && last ? { id: last.id, date: Number(last.get(field)) } : null };
}

export async function readOpportunity(db: Firestore, input: unknown) {
  const { id } = parse(z.object({ id: z.string().uuid() }).strict(), input);
  const snapshot = await db.collection(collection).doc(id).get();
  const data = snapshot.data() as Opportunity | undefined;
  requireValue(data?.state === 'published' && !deadlinePassed(data.deadline), 'This opportunity is closed or unavailable.');
  return opportunityDetail({ ...data, id });
}

export async function changeOpportunity(db: Firestore, actor: Actor, input: unknown) {
  const change = parse(changeSchema, input);
  if (change.operation === 'create' || change.operation === 'edit') {
    requireValue(!change.draft.companyLogo || validAnnouncementLogo(change.draft.companyLogo), 'Choose a valid compressed WebP logo.');
  }
  const ref = db.collection(collection).doc(change.id);
  const entry = audit(db, actor, `opportunity.${change.operation}`, change.id, `Curate opportunity: ${change.operation}`);
  await db.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    const now = Date.now();
    if (change.operation === 'create') {
      if (!snapshot.exists) {
        tx.create(ref, { ...change.draft, state: 'draft', version: 1, firstPublishedAt: null, feedPublishedAt: 0, updatedAt: now });
        writeAudit(tx, entry);
      }
      return;
    }
    const current = snapshot.data() as Opportunity | undefined;
    requireValue(current && current.version === change.version, 'This opportunity changed. Refresh the list and try again.');
    if (change.operation === 'delete') {
      requireValue(current.state === 'draft' && !current.firstPublishedAt, 'Only unpublished drafts can be deleted. Archive a published listing instead.');
      tx.delete(ref);
      writeAudit(tx, entry);
      return;
    }
    const draft = change.operation === 'edit' ? change.draft : current;
    const state = change.operation === 'publish' ? 'published' : change.operation === 'archive' ? 'archived' : current.state;
    if (change.operation === 'publish') requireValue(!deadlinePassed(draft.deadline, now), 'Update the deadline before publishing.');
    const firstPublishedAt = current.firstPublishedAt ?? (state === 'published' ? now : null);
    // Replace editable fields so clearing an optional field removes its previous value.
    const { id: _, ...content } = draft as Opportunity;
    tx.set(ref, { ...content, state, firstPublishedAt, feedPublishedAt: state === 'published' ? firstPublishedAt : 0, updatedAt: now, version: current.version + 1 });
    writeAudit(tx, entry);
  });
  return { saved: true };
}
