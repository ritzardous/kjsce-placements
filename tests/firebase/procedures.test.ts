import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { authorize, saveDraft, submit, review, vote, unpublish, deleteProcedure, manageSubmission, type Actor } from '../../functions/src/service.js';
import { community } from '../../functions/src/community.js';
import { replaceCompanyLogo } from '../../functions/src/admin-company-logo.js';
import { initialProcedureDraft, type ProcedureDraft } from '../../shared/procedures.js';

const app = initializeApp({ projectId: 'demo-placementstats' }, 'procedure-tests');
const db = getFirestore(app);
const google = { email_verified: true, firebase: { sign_in_provider: 'google.com' }, name: 'Private Contributor', email: 'private@example.test' };
const admin: Actor = { uid: 'procedures-admin', token: { ...google, role: 'admin' } };
const contributor = (): Actor => ({ uid: randomUUID(), token: google });
const body = 'I attended an aptitude test and then a technical interview covering arrays, SQL joins and my final year project. Practise the basics and explain your reasoning aloud.';
before(async () => {
  if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080') throw new Error('Emulator-only procedures test.');
  await db.doc('procedureCompanies/procedure-test-company').set({ name: 'Procedure Test Company', years: [2026] });
});
after(async () => { await deleteApp(app); });
async function fixture() {
  const actor = contributor(), id = randomUUID(), draft = { ...initialProcedureDraft(), companyKey: 'procedure-test-company', graduationYear:2026, role:'Software Engineer', campus: 'Off campus' as const, body };
  await saveDraft(db, actor, { id, expectedVersion: 0, draft });
  await submit(db, actor, { id, expectedVersion: 1 });
  return { actor, id, draft };
}
test('only verified Google accounts can mutate; admin claims are required for moderation', async () => {
  for (const actor of [undefined, { uid: 'a', token: {} }, { uid: 'a', token: { ...google, email_verified: false } }, { uid: 'a', token: { ...google, firebase: { sign_in_provider: 'password' } } }]) assert.throws(() => authorize(actor));
  assert.throws(() => authorize(contributor(), true));
  assert.doesNotThrow(() => authorize(admin, true));
  await assert.rejects(review(db, contributor(), { id: 'a', revision: 1, decision: 'approved', feedback: '' }));
});

test('clearing optional recruitment metadata replaces the draft map without losing submission metadata', async () => {
  const actor = contributor(), id = randomUUID(), ref = db.doc(`procedureSubmissions/${id}`);
  const draft = { ...initialProcedureDraft(), companyKey: 'procedure-test-company', body };
  await saveDraft(db, actor, { id, expectedVersion: 0, draft: { ...draft, campus: 'On campus' } });
  await ref.update({ maintenanceMarker: 'preserved' });
  await db.doc(`procedureLimits/${actor.uid}-draft`).delete();
  await saveDraft(db, actor, { id, expectedVersion: 1, draft: { ...draft, campus: 'Off campus' } });
  assert.equal((await ref.get()).data()!.draft.campus, 'Off campus');
  await db.doc(`procedureLimits/${actor.uid}-draft`).delete();
  await saveDraft(db, actor, { id, expectedVersion: 2, draft });
  const saved = (await ref.get()).data()!;
  assert.equal(Object.hasOwn(saved.draft, 'campus'), false);
  assert.equal(saved.draft.body, body);
  assert.equal(saved.draftVersion, 3);
  assert.equal(saved.maintenanceMarker, 'preserved');
});
test('submission stays private; pending locks drafts; approval publishes only the exact revision without email', async () => {
  const { actor, id, draft } = await fixture();
  assert.equal((await db.doc(`procedurePosts/${id}`).get()).exists, false);
  await assert.rejects(saveDraft(db, actor, { id, expectedVersion: 1, draft }));
  await assert.rejects(saveDraft(db, contributor(), { id, expectedVersion: 1, draft }));
  await assert.rejects(review(db, admin, { id, revision: 2, decision: 'approved', feedback: '' }));
  assert.deepEqual(await submit(db, actor, { id, expectedVersion: 1 }), { revision: 1 });
  assert.equal((await db.collection('procedureEmailOutbox').where('submissionId', '==', id).get()).size, 0);
  assert.equal((await db.doc(`procedureNotifications/${actor.uid}/items/${id}-1-submitted`).get()).data()!.title, 'Submitted for review');
  assert.equal((await db.doc(`procedureModeration/${id}-1-submitted`).get()).data()!.action, 'submitted');
  await review(db, admin, { id, revision: 1, decision: 'approved', feedback: '' });
  const published = (await db.doc(`procedurePosts/${id}`).get()).data()!;
  assert.equal(published.authorName, 'Community contributor');
  assert.equal(published.body, body);
  assert.equal(published.campus, 'Off campus');
  assert.equal((await db.doc(`procedureSubmissions/${id}/revisions/1`).get()).data()!.campus, 'Off campus');
  assert.equal(published.email, undefined);
  assert.equal(published.feedback, undefined);
  assert.equal(published.submittedAt, undefined);
  assert.equal(published.published, true);
  await review(db, admin, { id, revision: 1, decision: 'approved', feedback: '' });
  await assert.rejects(review(db, admin, { id, revision: 1, decision: 'rejected', feedback: 'Duplicate' }));
});
test('optimistic draft saves reject stale tabs, and changes requested can be revised while approval remains intact', async () => {
  const { actor, id, draft } = await fixture();
  await review(db, admin, { id, revision: 1, decision: 'changes_requested', feedback: 'Please identify the rounds you attended.' });
  await db.doc(`procedureLimits/${actor.uid}-draft`).delete();
  await saveDraft(db, actor, { id, expectedVersion: 1, draft: { ...draft, body: body + ' I attended the first two rounds.' } });
  await assert.rejects(saveDraft(db, actor, { id, expectedVersion: 1, draft }));
  await db.doc(`procedureLimits/${actor.uid}-submit`).delete();
  await submit(db, actor, { id, expectedVersion: 2 });
  await review(db, admin, { id, revision: 2, decision: 'approved', feedback: '' });
  const first = (await db.doc(`procedurePosts/${id}`).get()).data()!;
  await db.doc(`procedureLimits/${actor.uid}-draft`).delete();
  await saveDraft(db, actor, { id, expectedVersion: 2, draft: { ...draft, body: body + ' Additional preparation advice.' } });
  assert.equal((await db.doc(`procedurePosts/${id}`).get()).data()!.body, first.body);
  await db.doc(`procedureLimits/${actor.uid}-submit`).delete();
  await submit(db, actor, { id, expectedVersion: 3 });
  await assert.rejects(review(db, admin, { id, revision: 2, decision: 'approved', feedback: '' }));
  await review(db, admin, { id, revision: 3, decision: 'approved', feedback: '' });
  assert.equal((await db.doc(`procedurePosts/${id}`).get()).data()!.body, body + ' Additional preparation advice.');
});
test('concurrent likes stay exact and legacy downvotes can become likes', async () => {
  const { actor, id } = await fixture();
  await review(db, admin, { id, revision: 1, decision: 'approved', feedback: '' });
  await assert.rejects(vote(db, actor, { id, value: 1 }));
  const readers = Array.from({ length: 6 }, contributor);
  await Promise.all(readers.map(reader => vote(db, reader, { id, value: 1 })));
  let data = (await db.doc(`procedurePosts/${id}`).get()).data()!;
  assert.deepEqual([data.score, data.upvotes, data.downvotes], [6, 6, 0]);
  await vote(db, readers[0], { id, value: 1 }); // Retry does not count twice.
  await db.doc(`procedureLimits/${readers[0].uid}-vote`).delete();
  await assert.rejects(vote(db, readers[0], { id, value: -1 }));
  await vote(db, readers[0], { id, value: 0 });
  data = (await db.doc(`procedurePosts/${id}`).get()).data()!;
  assert.deepEqual([data.score, data.upvotes, data.downvotes], [5, 5, 0]);
  // A reaction stored before likes were introduced must be replaceable.
  await db.doc(`procedurePosts/${id}/votes/${readers[0].uid}`).set({ value: -1 });
  await db.doc(`procedurePosts/${id}`).update({ score: 4, downvotes: 1 });
  await db.doc(`procedureLimits/${readers[0].uid}-vote`).delete();
  await vote(db, readers[0], { id, value: 1 });
  data = (await db.doc(`procedurePosts/${id}`).get()).data()!;
  assert.deepEqual([data.score, data.upvotes, data.downvotes], [6, 6, 0]);
  await assert.rejects(unpublish(db,admin,{id,expectedRevision:0,reason:'Stale publication view'}),/published version changed/);
  const unpublished=await unpublish(db, admin, { id, expectedRevision:1, reason: 'Needs correction' });
  assert.ok(unpublished.auditId);
  assert.equal((await db.doc(`procedureModeration/${unpublished.auditId}`).get()).data()!.action,'unpublished');
  assert.equal((await db.doc(`procedurePosts/${id}`).get()).data()!.published, false);
  await assert.rejects(vote(db, contributor(), { id, value: 1 }));
});
test('submission validation and throttling reject empty content and rapid separate submissions', async () => {
  const actor = contributor(), id = randomUUID();
  await saveDraft(db, actor, { id, expectedVersion: 0, draft: initialProcedureDraft() });
  await assert.rejects(submit(db, actor, { id, expectedVersion: 1 }));
  const first = await fixture(), second = randomUUID();
  await db.doc(`procedureLimits/${first.actor.uid}-draft`).delete();
  await saveDraft(db, first.actor, { id: second, expectedVersion: 0, draft: first.draft });
  await assert.rejects(submit(db, first.actor, { id: second, expectedVersion: 1 }), (e: unknown) => (e as { code: string }).code === 'resource-exhausted');
});


test('custom attribution is validated and approval publishes the chosen name without leaking unused names', async()=>{
  for(const attribution of ['custom','name','anonymous'] as const){
    const actor=contributor(),id=randomUUID();
    const draft={...initialProcedureDraft(),companyKey:'procedure-test-company',graduationYear:2026,role:'Software Engineer',campus:'On campus',body,attribution,customName:'  Campus Mentor  '};
    if(attribution==='custom'){
      await saveDraft(db,actor,{id,expectedVersion:0,draft:{...draft,customName:'   '}});
      await assert.rejects(submit(db,actor,{id,expectedVersion:1}),/public name/);
      await db.doc(`procedureLimits/${actor.uid}-draft`).delete();
      await saveDraft(db,actor,{id,expectedVersion:1,draft});
    }else await saveDraft(db,actor,{id,expectedVersion:0,draft});
    await submit(db,actor,{id,expectedVersion:attribution==='custom'?2:1});
    await review(db,admin,{id,revision:1,decision:'approved',feedback:''});
    const post=(await db.doc(`procedurePosts/${id}`).get()).data()!;
    assert.equal(post.authorName,attribution==='custom'?'Campus Mentor':attribution==='name'?'Private Contributor':'Community contributor');
    assert.equal(post.customName,attribution==='custom'?'Campus Mentor':'');
    assert.equal(post.email,undefined);
    assert.equal((await db.doc(`procedurePreferences/${actor.uid}`).get()).data()!.customName,'Campus Mentor');
  }
});


test('owners can withdraw, unpublish and permanently delete; stale edits and other users cannot undo deletion',async()=>{
 const {actor,id,draft}=await fixture();
 await assert.rejects(manageSubmission(db,contributor(),{id,expectedVersion:1,action:'delete'}));
 await assert.rejects(manageSubmission(db,actor,{id,expectedVersion:0,action:'delete'}));
 await manageSubmission(db,actor,{id,expectedVersion:1,action:'withdraw'});
 assert.equal((await db.doc(`procedureSubmissions/${id}`).get()).data()!.status,'draft');
 await assert.rejects(review(db,admin,{id,revision:1,decision:'approved',feedback:''}));
 await db.doc(`procedureLimits/${actor.uid}-draft`).delete();
 await saveDraft(db,actor,{id,expectedVersion:2,draft});
 await db.doc(`procedureLimits/${actor.uid}-submit`).delete();
 await submit(db,actor,{id,expectedVersion:3});
 await review(db,admin,{id,revision:2,decision:'approved',feedback:''});
 await manageSubmission(db,actor,{id,expectedVersion:3,action:'hide'});
 assert.equal((await db.doc(`procedurePosts/${id}`).get()).data()!.published,false);
 assert.equal((await db.doc(`procedureSubmissions/${id}`).get()).data()!.hasPublished,false);
 await db.doc(`procedurePosts/${id}/votes/test`).set({value:1});
 await db.doc(`procedureQuestions/delete-${id}`).set({postId:id,body:'A discussion'});
 await db.doc(`procedureReports/delete-${id}`).set({postId:id,content:'A copied experience'});
 await manageSubmission(db,actor,{id,expectedVersion:4,action:'delete'});
 assert.equal((await db.doc(`procedurePosts/${id}`).get()).exists,false);
 assert.equal((await db.doc(`procedurePosts/${id}/votes/test`).get()).exists,false);
 assert.equal((await db.doc(`procedureSubmissions/${id}`).get()).data()!.draft,undefined);
 assert.equal((await db.collection(`procedureSubmissions/${id}/revisions`).get()).size,0);
 assert.equal((await db.doc(`procedureQuestions/delete-${id}`).get()).exists,false);
 assert.equal((await db.doc(`procedureReports/delete-${id}`).get()).exists,false);
 await assert.rejects(saveDraft(db,actor,{id,expectedVersion:5,draft}));
 await assert.rejects(review(db,admin,{id,revision:2,decision:'approved',feedback:''}));
 await manageSubmission(db,actor,{id,expectedVersion:4,action:'delete'});
});


test('deleting a published experience removes it from the account and prevents further interactions',async()=>{
 const {actor,id}=await fixture();
 await review(db,admin,{id,revision:1,decision:'approved',feedback:''});
 await assert.rejects(manageSubmission(db,admin,{id,expectedVersion:1,action:'delete'}));
 await manageSubmission(db,actor,{id,expectedVersion:1,action:'delete'});
 assert.equal((await db.doc(`procedurePosts/${id}`).get()).exists,false);
 const result=await community(db,actor,{action:'contributions',payload:{}}) as {rows:{id:string}[]};
 assert.equal(result.rows.some(row=>row.id===id),false);
 const impact=await community(db,actor,{action:'impact',payload:{}}) as {total:number;published:number};
 assert.equal(impact.total,0);assert.equal(impact.published,0);
 await assert.rejects(community(db,contributor(),{action:'ask',payload:{postId:id,body:'What coding topics should I practise?'}}));
 await assert.rejects(community(db,contributor(),{action:'report',payload:{postId:id,target:'post',reason:'outdated',details:''}}));
});

test('deleting a pending experience wins against a concurrent admin approval',async()=>{
 const {actor,id}=await fixture();
 const results=await Promise.allSettled([
  review(db,admin,{id,revision:1,decision:'approved',feedback:''}),
  manageSubmission(db,actor,{id,expectedVersion:1,action:'delete'})
 ]);
 assert.equal(results[1].status,'fulfilled');
 assert.equal((await db.doc(`procedurePosts/${id}`).get()).exists,false);
 assert.equal((await db.doc(`procedureSubmissions/${id}`).get()).data()!.deleted,true);
 assert.equal((await db.collection(`procedureSubmissions/${id}/revisions`).get()).size,0);
});


test('admins can delete a published experience permanently with an exact revision and audit trail',async()=>{
 const {actor,id,draft}=await fixture();
 await review(db,admin,{id,revision:1,decision:'approved',feedback:''});
 await assert.rejects(deleteProcedure(db,actor,{id,expectedRevision:1,reason:'Not allowed'}),/Admin access/);
 await assert.rejects(deleteProcedure(db,admin,{id,expectedRevision:0,reason:'Stale view'}),/changed/);
 await db.doc(`procedurePosts/${id}/votes/reader`).set({value:1});
 await db.doc(`procedureQuestions/admin-delete-${id}`).set({postId:id,body:'A discussion'});
 await db.doc(`procedureReports/admin-delete-${id}`).set({postId:id,content:'A report'});
 const deleted=await deleteProcedure(db,admin,{id,expectedRevision:1,reason:'Privacy request'});
 assert.ok(deleted.auditId);
 assert.equal((await db.doc(`procedureModeration/${deleted.auditId}`).get()).data()!.action,'deleted_by_admin');
 assert.equal((await db.doc(`procedurePosts/${id}`).get()).exists,false);
 assert.equal((await db.doc(`procedurePosts/${id}/votes/reader`).get()).exists,false);
 assert.equal((await db.collection(`procedureSubmissions/${id}/revisions`).get()).size,0);
 assert.equal((await db.doc(`procedureQuestions/admin-delete-${id}`).get()).exists,false);
 assert.equal((await db.doc(`procedureReports/admin-delete-${id}`).get()).exists,false);
 const submission=(await db.doc(`procedureSubmissions/${id}`).get()).data()!;
 assert.equal(submission.deleted,true);assert.equal(submission.hasPublished,false);
 assert.ok((await db.collection(`procedureNotifications/${actor.uid}/items`).where('submissionId','==',id).where('type','==','content_hidden').get()).size>=1);
 await assert.rejects(saveDraft(db,actor,{id,expectedVersion:submission.draftVersion,draft}),/deleted/);
 const publishedQueue=await community(db,admin,{action:'queue',payload:{tab:'published'}}) as {rows:{id:string}[]};
 const reviewedQueue=await community(db,admin,{action:'queue',payload:{tab:'reviewed'}}) as {rows:{id:string}[]};
 assert.equal(publishedQueue.rows.some(row=>row.id===id),false);
 assert.equal(reviewedQueue.rows.some(row=>row.id===id),false);
});

test('unpublishing also withdraws a pending revision so an admin cannot put it back online',async()=>{
 const {actor,id,draft}=await fixture();
 await review(db,admin,{id,revision:1,decision:'approved',feedback:''});
 await db.doc(`procedureLimits/${actor.uid}-draft`).delete();
 await saveDraft(db,actor,{id,expectedVersion:1,draft});
 await db.doc(`procedureLimits/${actor.uid}-submit`).delete();
 await submit(db,actor,{id,expectedVersion:2});
 await manageSubmission(db,actor,{id,expectedVersion:2,action:'hide'});
 assert.equal((await db.doc(`procedureSubmissions/${id}`).get()).data()!.status,'draft');
 await assert.rejects(review(db,admin,{id,revision:2,decision:'approved',feedback:''}));
 assert.equal((await db.doc(`procedurePosts/${id}`).get()).data()!.published,false);
});

test('a missing company and its experience only appear after admin approval', async () => {
  const actor = contributor(), id = randomUUID(), key = 'new-company-' + randomUUID();
  const name = key.toUpperCase();
  const company = db.doc('procedureCompanies/' + key), post = db.doc('procedurePosts/' + id);
  const draft: ProcedureDraft = {
    ...initialProcedureDraft(), companyProposal: { name, employmentType: 'Internship', compensation: 25000 },
    graduationYear: 2027, role: 'Software Engineering Intern', campus: 'Off campus', outcome: 'Not selected', body,
  };
  await assert.rejects(community(db, actor, { action: 'createCompany', payload: { name } }), /submit it for review/i);
  const logo = 'data:image/webp;base64,UklGRjwAAABXRUJQVlA4IDAAAADQAQCdASoIAAgAAUAmJaACdLoB+AADsAD+8ut//NgVzXPv9//S4P0uD9Lg/9KQAAA=';
  const logoRequest = { action: 'setExperienceCompanyLogo', payload: { id, expectedRevision: 2, expectedLogo: null, logo } };
  await saveDraft(db, actor, { id, expectedVersion: 0, draft: {
    ...draft, companyProposal: { ...draft.companyProposal!, logo },
  } });
  assert.deepEqual((await db.doc(`procedureSubmissions/${id}`).get()).data()?.draft.companyProposal, draft.companyProposal);
  assert.equal((await company.get()).exists, false);
  await submit(db, actor, { id, expectedVersion: 1 });
  const context = await community(db, admin, { action: 'reviewContext', payload: { id, revision: 1 } }) as { snapshot: { companyProposal: unknown } };
  assert.deepEqual(context.snapshot.companyProposal, draft.companyProposal);
  assert.equal((await company.get()).exists, false);
  assert.equal((await post.get()).exists, false);
  await assert.rejects(review(db, actor, { id, revision: 1, decision: 'approved', feedback: '' }), /admin access/i);
  await assert.rejects(community(db, admin, logoRequest), /published experience changed/i);
  await assert.rejects(review(db, admin, { id, revision: 1, decision: 'approved', feedback: '', companyLogo: 'data:image/webp;base64,AAAA' }), /valid company logo/i);
  await review(db, admin, { id, revision: 1, decision: 'rejected', feedback: 'Please clarify the role.' });
  assert.equal((await company.get()).exists, false);
  assert.equal((await post.get()).exists, false);
  await db.doc(`procedureLimits/${actor.uid}-draft`).delete();
  await db.doc(`procedureLimits/${actor.uid}-submit`).delete();
  await saveDraft(db, actor, { id, expectedVersion: 1, draft });
  await submit(db, actor, { id, expectedVersion: 2 });
  await review(db, admin, { id, revision: 2, decision: 'approved', feedback: '' });
  assert.deepEqual((await company.get()).data()?.years, []);
  assert.equal((await company.get()).data()?.source, 'community');
  assert.equal((await db.doc('procedureCompanyCreations/' + key).get()).data()?.createdBy, actor.uid);
  const published = (await post.get()).data()!;
  assert.equal(published.published, true);
  assert.equal(published.companyKey, key);
  assert.equal(published.employmentType, 'Internship');
  assert.equal(published.outcome, 'Not selected');
  assert.equal(published.compensation, 25000);
  assert.equal(published.companyProposal, undefined);
  assert.equal(published.companyLogo, undefined);
  await assert.rejects(community(db, actor, logoRequest), /admin access/i);
  await community(db, admin, logoRequest);
  await community(db, admin, logoRequest);
  assert.equal((await post.get()).data()?.companyLogo, logo);
  assert.equal((await post.get()).data()?.publishedAt, published.publishedAt);
  const logoEvents = await db.collection('procedureModeration').where('submissionId', '==', id).get();
  assert.equal(logoEvents.docs.filter(row => row.data().action === 'company_logo_updated').length, 1);

  const second = db.doc('procedurePosts/' + randomUUID());
  const hidden = db.doc('procedurePosts/' + randomUUID());
  await second.set({...published, id:second.id});
  await hidden.set({...published, id:hidden.id, published:false});
  assert.deepEqual(await replaceCompanyLogo(db,admin,{company:key,logo,scope:'experiences'}),{experiences:2});
  assert.equal((await second.get()).data()?.companyLogo,logo);
  assert.equal((await second.get()).data()?.publishedAt,published.publishedAt);
  assert.equal((await hidden.get()).data()?.companyLogo,undefined);
});

test('incomplete interview details save privately but cannot be submitted',async()=>{
 for(const missing of ['campus','graduationYear','role'] as const){
  const actor=contributor(),id=randomUUID(),draft:ProcedureDraft={...initialProcedureDraft(),companyKey:'procedure-test-company',body,campus:'On campus' as const,graduationYear:2027,role:'Custom company role'};
  if(missing==='campus')delete draft.campus;
  if(missing==='graduationYear')draft.graduationYear=null;
  if(missing==='role')draft.role='';
  await saveDraft(db,actor,{id,expectedVersion:0,draft});
  await assert.rejects(submit(db,actor,{id,expectedVersion:1}));
  assert.equal((await db.doc(`procedureSubmissions/${id}`).get()).data()!.status,'draft');
 }
});
