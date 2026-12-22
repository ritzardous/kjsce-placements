import { documentId } from '../../shared/document-id.js';
import { createHash } from 'node:crypto';
import { canonicalCompanyKey, canonicalCompanyName } from '../../shared/company-identity.js';
import { writeNotification } from './notifications.js';
import { invalidateCompanyDiscovery } from './company-discovery.js';
import { prepareDirectoryChange } from './company-directory.js';
import { validAnnouncementLogo } from './company-logo.js';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
export { HttpsError };
import { z } from 'zod';
import { procedureDraftSchema, submissionSchema } from '../../shared/procedures.js';
import { hasHiddenText, hiddenTextMessage } from '../../shared/text-safety.js';

export type Actor = { uid: string; token: Record<string, unknown> };
export function authorize(actor: Actor | undefined, admin = false): Actor {
  const firebase = actor?.token.firebase as { sign_in_provider?: string } | undefined;
  if (!actor || firebase?.sign_in_provider !== 'google.com' || actor.token.email_verified !== true) throw new HttpsError('unauthenticated', 'Sign in with a verified Google account.');
  if (admin && actor.token.role !== 'admin') throw new HttpsError('permission-denied', 'Admin access is required.');
  return actor;
}
const idSchema = documentId();
const versionSchema = z.number().int().nonnegative();
const reviewLogoSchema = z.string().max(11000).refine(validAnnouncementLogo, 'Choose a valid company logo.');
function parse<T>(schema: z.ZodType<T>, value: unknown): T { const result = schema.safeParse(value); if (!result.success) throw new HttpsError('invalid-argument', result.error.issues[0]?.message ?? 'Invalid request.'); return result.data; }
function requireCondition(value: unknown, message: string): asserts value { if (!value) throw new HttpsError('failed-precondition', message); }
async function limit(db: Firestore, tx: Transaction, actor: Actor, action: string, minimum: number) {
  const ref = db.doc(`procedureLimits/${actor.uid}-${action}`), snap = await tx.get(ref), now = Date.now();
  if (snap.exists && now - snap.data()!.at < minimum) throw new HttpsError('resource-exhausted', 'Please wait a moment before trying again.');
  return () => tx.set(ref, { at: now });
}

async function resolveProposedCompany(db: Firestore, tx: Transaction, name: string) {
  const normalized = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const hash = (value: string) => createHash('sha256').update(value).digest('hex');
  const key = canonicalCompanyKey(normalized.length > 90
    ? normalized.slice(0, 70) + '-' + hash(normalized).slice(0, 16)
    : normalized || 'company-' + hash(name.toLowerCase()).slice(0, 24));
  const candidate = await tx.get(db.doc(`procedureCompanies/${key}`));
  const alias = candidate.data()?.aliasOf;
  const company = alias ? await tx.get(db.doc(`procedureCompanies/${alias}`)) : candidate;
  requireCondition(!alias || (company.exists && !company.data()?.aliasOf), 'Company unavailable. Choose another name.');
  return { ref: company.ref, exists: company.exists, name: company.data()?.name ?? canonicalCompanyName(key, name.replace(/\s+/g, ' ')) };
}

export async function saveDraft(db: Firestore, actorValue: Actor | undefined, value: unknown) {
  const actor = authorize(actorValue), input = parse(z.object({ id: idSchema, expectedVersion: versionSchema, draft: procedureDraftSchema }).strict(), value);
  return db.runTransaction(async tx => {
    const ref = db.doc(`procedureSubmissions/${input.id}`), snap = await tx.get(ref), old = snap.data();
    if (old && old.ownerUid !== actor.uid) throw new HttpsError('permission-denied', 'This draft belongs to another contributor.');
    requireCondition(!old?.deleted, 'This experience was deleted. Start a new experience instead.');
    requireCondition((old?.draftVersion ?? 0) === input.expectedVersion, 'This draft changed in another tab. Reload before editing.');
    requireCondition(old?.status !== 'pending', 'This revision is awaiting review.');
    let companyName = input.draft.companyProposal?.name ?? '';
    if (input.draft.companyKey) {
      const company = await tx.get(db.doc(`procedureCompanies/${input.draft.companyKey}`));
      requireCondition(company.exists && !company.data()!.aliasOf, 'Choose a company from the recruiter directory.');
      companyName = company.data()!.name;
    }
    const stampLimit = await limit(db, tx, actor, 'draft', 300);
    const version = input.expectedVersion + 1;
    const savedDraft = { ownerUid: actor.uid, draft: input.draft, companyName, draftVersion: version, revision: old?.revision ?? 0, status: 'draft', feedback: old?.feedback ?? '', updatedAt: Date.now(), hasPublished: old?.hasPublished ?? false };
    // Replace the complete validated draft map so clearing optional metadata
    // removes its old value, while preserving unrelated submission fields.
    if (snap.exists) tx.update(ref, savedDraft); else tx.create(ref, savedDraft);
    tx.set(db.doc(`procedurePreferences/${actor.uid}`), { graduationYear: input.draft.graduationYear, role: input.draft.role, attribution: input.draft.attribution, customName: input.draft.customName });
    stampLimit();
    return { version };
  });
}

export async function submit(db: Firestore, actorValue: Actor | undefined, value: unknown) {
  const actor = authorize(actorValue), input = parse(z.object({ id: idSchema, expectedVersion: versionSchema }).strict(), value);
  return db.runTransaction(async tx => {
    const ref = db.doc(`procedureSubmissions/${input.id}`), snap = await tx.get(ref), old = snap.data();
    if (!old || old.ownerUid !== actor.uid) throw new HttpsError('permission-denied', 'Draft not available.');
    requireCondition(!old.deleted, 'This experience was deleted. Start a new experience instead.');
    requireCondition(old.draftVersion === input.expectedVersion, 'Draft changed. Reload and try again.');
    if (old.status === 'pending') return { revision: old.revision }; // Safe retry after a lost response.
    const draft = parse(submissionSchema, old.draft);
    const company = draft.companyProposal
      ? await resolveProposedCompany(db, tx, draft.companyProposal.name)
      : await tx.get(db.doc(`procedureCompanies/${draft.companyKey}`)).then(doc => {
        requireCondition(doc.exists && !doc.data()?.aliasOf, 'Choose a company from the recruiter directory.');
        return { ref: doc.ref, name: doc.data()!.name };
      });
    const companyKey = company.ref.id, companyName = company.name;
    const stampLimit = await limit(db, tx, actor, 'submit', 30_000);
    const revision = old.revision + 1, eventId = `${input.id}-${revision}-submitted`, now = Date.now();
    const authorName = draft.attribution === 'custom' ? draft.customName : draft.attribution === 'name' ? String(actor.token.name ?? 'Contributor').slice(0, 100) : 'Community contributor';
    // An unused custom name stays private when another attribution option is chosen.
    tx.create(ref.collection('revisions').doc(String(revision)), { ...draft, companyKey, customName: draft.attribution === 'custom' ? draft.customName : '', authorUid: actor.uid, authorName, companyName, revision, submittedAt: now });
    tx.update(ref, { status: 'pending', revision, companyName, feedback: '', updatedAt: now });
    tx.create(db.doc(`procedureModeration/${eventId}`), { submissionId: input.id, ownerUid: actor.uid, actorUid: actor.uid, revision, action: 'submitted', companyName, createdAt: now });
    writeNotification(db, tx, actor.uid, eventId, { type: 'submitted', submissionId: input.id, title: 'Submitted for review', message: `${companyName}: revision ${revision} is awaiting approval.`, revision, ...(!draft.companyProposal ? { companyKey } : {}), companyName, experienceTitle: draft.title || '' }, now, eventId);
    stampLimit();
    return { revision };
  });
}

export async function review(db: Firestore, actorValue: Actor | undefined, value: unknown) {
  const actor = authorize(actorValue, true), input = parse(z.object({ id: idSchema, revision: versionSchema, decision: z.enum(['approved', 'changes_requested', 'rejected']), feedback: z.string().trim().max(2000).refine(value=>!hasHiddenText(value),hiddenTextMessage), companyLogo: reviewLogoSchema.optional() }).strict(), value);
  requireCondition(input.decision === 'approved' || input.feedback.length > 0, 'Explain what needs changing or why the post was rejected.');
  requireCondition(!input.companyLogo || input.decision === 'approved', 'A company logo can be added when approving the experience.');
  const result=await db.runTransaction(async tx => {
    const ref = db.doc(`procedureSubmissions/${input.id}`), snap = await tx.get(ref), old = snap.data();
    requireCondition(old && old.revision === input.revision, 'A newer revision exists. Refresh the review queue.');
    if (old.status === input.decision) return { status: old.status };
    requireCondition(old.status === 'pending', 'This revision has already been reviewed.');
    const revision = await tx.get(ref.collection('revisions').doc(String(input.revision)));
    requireCondition(revision.exists, 'Submitted revision is missing.');
    const postRef = db.doc(`procedurePosts/${input.id}`), post = await tx.get(postRef), now = Date.now();
    let companyName = old.companyName || '';
    if (input.decision === 'approved') {
      const { submittedAt: _submitted, companyProposal, companyLogo: _unreviewedLogo, ...snapshot } = revision.data()!;
      requireCondition(!input.companyLogo || companyProposal, 'This experience has no company proposal.');
      if (companyProposal) {
        const company = await resolveProposedCompany(db, tx, companyProposal.name);
        if (!company.exists) {
          const row = { name: company.name, years: [], source: 'community', createdAt: now };
          const publish = await prepareDirectoryChange(db, tx, [{ key: company.ref.id, value: row }]);
          tx.create(company.ref, row);
          tx.create(db.doc(`procedureCompanyCreations/${company.ref.id}`), { createdBy: old.ownerUid, createdAt: now });
          publish();
        }
        companyName = company.name;
        Object.assign(snapshot, { companyKey: company.ref.id, companyName, employmentType: companyProposal.employmentType });
        if (companyProposal.compensation !== undefined) snapshot.compensation = companyProposal.compensation;
      }
      const previous = post.data();
      const companyLogo = input.companyLogo ?? (previous?.companyKey === snapshot.companyKey ? previous?.companyLogo : undefined);
      if (companyLogo) snapshot.companyLogo = companyLogo;
      tx.set(postRef, { ...snapshot, published: true, publishedAt: now, score: post.data()?.score ?? 0, upvotes: post.data()?.upvotes ?? 0, downvotes: post.data()?.downvotes ?? 0 });
    }
    tx.update(ref, { status: input.decision, companyName, feedback: input.feedback, updatedAt: now, hasPublished: input.decision === 'approved' || old.hasPublished === true });
    tx.create(db.doc(`procedureModeration/${input.id}-${input.revision}-reviewed`), { submissionId: input.id, ownerUid: old.ownerUid, actorUid: actor.uid, revision: input.revision, action: input.decision, feedback: input.feedback, adminUid: actor.uid, turnaroundMs: now - revision.data()!.submittedAt, createdAt: now });
    writeNotification(db, tx, old.ownerUid, `${input.id}-${input.revision}-reviewed`, { type: input.decision, submissionId: input.id, title: input.decision === 'approved' ? 'Experience approved' : input.decision === 'changes_requested' ? 'Changes requested' : 'Submission rejected', message: input.feedback || 'Your experience is now available to readers.', revision: input.revision, companyName, experienceTitle: revision.data()!.title || '' }, now, `${input.id}-${input.revision}-reviewed`);
    return { status: input.decision };
  });
  invalidateCompanyDiscovery(db);
  return result;
}

export async function setExperienceCompanyLogo(db: Firestore, actorValue: Actor | undefined, value: unknown) {
  const actor = authorize(actorValue, true);
  const input = parse(z.object({
    id: idSchema, expectedRevision: versionSchema, expectedLogo: z.string().max(11000).nullable(), logo: reviewLogoSchema,
  }).strict(), value);
  const result = await db.runTransaction(async tx => {
    const ref = db.doc(`procedurePosts/${input.id}`);
    const post = (await tx.get(ref)).data();
    requireCondition(post?.published && post.revision === input.expectedRevision, 'The published experience changed. Reload the review before saving its logo.');
    const revision = await tx.get(db.doc(`procedureSubmissions/${input.id}/revisions/${input.expectedRevision}`));
    requireCondition(revision.data()?.companyProposal, 'This experience has no company proposal.');
    if (post.companyLogo === input.logo) return { logo: input.logo };
    requireCondition((post.companyLogo ?? null) === input.expectedLogo, 'The company logo changed. Reload the review before saving.');
    tx.update(ref, { companyLogo: input.logo });
    tx.create(db.collection('procedureModeration').doc(), {
      submissionId: input.id, ownerUid: post.authorUid, adminUid: actor.uid, actorUid: actor.uid,
      revision: input.expectedRevision, action: 'company_logo_updated', createdAt: Date.now(),
    });
    return { logo: input.logo };
  });
  invalidateCompanyDiscovery(db);
  return result;
}

export async function unpublish(db: Firestore, actorValue: Actor | undefined, value: unknown):Promise<{unpublished:boolean;auditId?:string}> {
  const actor = authorize(actorValue, true), input = parse(z.object({ id: idSchema, expectedRevision:versionSchema, reason: z.string().trim().min(1).max(2000).refine(value=>!hasHiddenText(value),hiddenTextMessage) }).strict(), value);
  const result=await db.runTransaction(async tx => {
    const ref = db.doc(`procedurePosts/${input.id}`), post = await tx.get(ref);
    requireCondition(post.exists, 'Post not found.');
    requireCondition(post.data()!.revision === input.expectedRevision, 'The published version changed. Reload it before unpublishing.');
    if (!post.data()!.published) return { unpublished: true };
    tx.update(ref, { published: false });
    tx.update(db.doc(`procedureSubmissions/${input.id}`), { hasPublished: false, feedback: input.reason, updatedAt: Date.now() });
    const auditRef=db.collection('procedureModeration').doc();
    tx.create(auditRef, { submissionId: input.id, revision: post.data()!.revision, action: 'unpublished', feedback: input.reason, adminUid: actor.uid, createdAt: Date.now() });
    writeNotification(db, tx, post.data()!.authorUid, `unpublished:${input.id}:${post.data()!.revision}:${post.data()!.publishedAt}`, { type: 'unpublished', submissionId: input.id, title: 'Experience unpublished', message: input.reason, revision: post.data()!.revision, companyName: post.data()!.companyName || '' });
    return { unpublished: true, auditId: auditRef.id };
  });
  invalidateCompanyDiscovery(db);
  return result;
}

export async function deleteProcedure(db: Firestore, actorValue: Actor | undefined, value: unknown):Promise<{deleted:boolean;auditId?:string}> {
  const actor=authorize(actorValue,true),input=parse(z.object({id:idSchema,expectedRevision:versionSchema,reason:z.string().trim().min(1).max(2000).refine(value=>!hasHiddenText(value),hiddenTextMessage)}).strict(),value);
  const ref=db.doc(`procedureSubmissions/${input.id}`),postRef=db.doc(`procedurePosts/${input.id}`);
  const result=await db.runTransaction(async tx=>{
    const snap=await tx.get(ref),post=await tx.get(postRef),old=snap.data(),published=post.data();
    requireCondition(snap.exists||post.exists,'Experience not found.');
    const revision=published?.revision??old?.revision??0;
    requireCondition(revision===input.expectedRevision,'The experience changed. Reload it before deleting.');
    const now=Date.now();
    if(snap.exists&&old){
      // Retain an ownership/version marker so an autosave in an old tab cannot recreate deleted writing.
      tx.set(ref,{ownerUid:old.ownerUid,draftVersion:(old.draftVersion??0)+1,revision:old.revision,deleted:true,hasPublished:false,updatedAt:now});
    }
    tx.delete(postRef);
    const auditRef=db.collection('procedureModeration').doc();
    tx.create(auditRef,{submissionId:input.id,revision,action:'deleted_by_admin',feedback:input.reason,adminUid:actor.uid,createdAt:now});
    if(published){
      writeNotification(db,tx,published.authorUid,`deleted:${input.id}:${revision}:${published.publishedAt}`,{type:'content_hidden',submissionId:input.id,title:'Experience deleted',message:input.reason,revision,companyName:published.companyName||''},now);
    }
    return {deleted:true,auditId:auditRef.id};
  });
  // Cleanup is retryable after a lost response; the transaction already removed public access.
  await db.recursiveDelete(ref.collection('revisions'));
  await db.recursiveDelete(postRef);
  for(const collection of ['procedureQuestions','procedureReports']){
    for(;;){const rows=await db.collection(collection).where('postId','==',input.id).limit(400).get();if(rows.empty)break;const batch=db.batch();rows.docs.forEach(row=>batch.delete(row.ref));await batch.commit();}
  }
  invalidateCompanyDiscovery(db);
  return result;
}

export async function vote(db: Firestore, actorValue: Actor | undefined, value: unknown) {
  const actor = authorize(actorValue), input = parse(z.object({ id: idSchema, value: z.union([z.literal(0), z.literal(1)]) }).strict(), value);
  const result=await db.runTransaction(async tx => {
    const postRef = db.doc(`procedurePosts/${input.id}`), voteRef = postRef.collection('votes').doc(actor.uid);
    const post = await tx.get(postRef), previous = await tx.get(voteRef);
    requireCondition(post.exists && post.data()!.published, 'This post is not available.');
    requireCondition(post.data()!.authorUid !== actor.uid, 'You cannot like your own experience.');
    const before = previous.data()?.value ?? 0, after = input.value;
    if (before === after) return { value: after };
    const stampLimit = await limit(db, tx, actor, 'vote', 500);
    tx.update(postRef, { score: post.data()!.score + after - before, upvotes: post.data()!.upvotes + Number(after === 1) - Number(before === 1), downvotes: post.data()!.downvotes - Number(before === -1) });
    if (after === 0) tx.delete(voteRef); else tx.set(voteRef, { value: after });
    stampLimit();
    return { value: after };
  });
  invalidateCompanyDiscovery(db);
  return result;
}

export async function manageSubmission(db: Firestore, actorValue: Actor | undefined, value: unknown) {
  const actor=authorize(actorValue),input=parse(z.object({id:idSchema,expectedVersion:versionSchema,action:z.enum(['withdraw','hide','delete'])}).strict(),value);
  const ref=db.doc(`procedureSubmissions/${input.id}`),postRef=db.doc(`procedurePosts/${input.id}`);
  const result=await db.runTransaction(async tx=>{
    const snap=await tx.get(ref),old=snap.data();
    if(!old||old.ownerUid!==actor.uid)throw new HttpsError('permission-denied','You can only manage your own experiences.');
    if(old.deleted){requireCondition(input.action==='delete','This experience has already been deleted.');return {deleted:true};}
    requireCondition(old.draftVersion===input.expectedVersion,'Your experience changed. Refresh contributions before trying again.');
    const post=await tx.get(postRef),now=Date.now();
    if(input.action==='delete'){
      // Retain an empty ownership/version marker so autosave in an old tab cannot recreate deleted writing.
      tx.set(ref,{ownerUid:actor.uid,draftVersion:old.draftVersion+1,revision:old.revision,deleted:true,updatedAt:now});
      tx.delete(postRef);
      return {deleted:true};
    }
    if(input.action==='withdraw'){
      requireCondition(old.status==='pending','Only a pending submission can be withdrawn. Refresh contributions.');
      tx.update(ref,{status:'draft',draftVersion:old.draftVersion+1,updatedAt:now});
    }else{
      requireCondition(post.exists&&post.data()!.published,'This experience is already offline. Refresh contributions.');
      tx.update(postRef,{published:false});
      tx.update(ref,{hasPublished:false,...(old.status==='pending'?{status:'draft'}:{}),draftVersion:old.draftVersion+1,updatedAt:now});
    }
    tx.create(db.collection('procedureModeration').doc(),{submissionId:input.id,ownerUid:actor.uid,actorUid:actor.uid,revision:old.revision,action:input.action==='withdraw'?'withdrawn':'unpublished_by_author',createdAt:now});
    return {deleted:false};
  });
  invalidateCompanyDiscovery(db);
  if(input.action==='delete'){
    // Cleanup is retryable after a lost response; the transaction already removed public access.
    await db.recursiveDelete(ref.collection('revisions'));
    await db.recursiveDelete(postRef);
    for(const collection of ['procedureQuestions','procedureReports']){
      for(;;){const rows=await db.collection(collection).where('postId','==',input.id).limit(400).get();if(rows.empty)break;const batch=db.batch();rows.docs.forEach(row=>batch.delete(row.ref));await batch.commit();}
    }
  }
  return result;
}
