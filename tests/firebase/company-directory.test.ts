import test from 'node:test';
import assert from 'node:assert/strict';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {review, saveDraft, submit} from '../../functions/src/service.js';
import {initialProcedureDraft} from '../../shared/procedures.js';
import {publishCompanyDirectory} from '../../functions/src/company-directory.js';
import {companyDirectorySchema} from '../../shared/company-directory.js';

test('compact catalog includes concurrent company creation atomically without private metadata',async t=>{
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
  const app=initializeApp({projectId:'demo-compact-directory'},'compact-directory-test'),db=getFirestore(app);
  t.after(()=>deleteApp(app));
  await db.doc('procedureCompanies/example').set({name:'Example',years:[2027],createdBy:'private'});
  const publication=await publishCompanyDirectory(db);
  assert.equal(publication.companies,1);
  const token = { firebase: { sign_in_provider: 'google.com' }, email_verified: true };
  const admin = { uid: 'directory-admin', token: { ...token, role: 'admin' } };
  const submissions = [['approval-a', 'Compact Alpha'], ['approval-b', 'COMPACT ALPHA'], ['approval-c', 'Compact Beta']];
  await Promise.all(submissions.map(async ([id, name]) => {
    const actor = { uid: 'directory-creator-' + id, token };
    const draft = { ...initialProcedureDraft(), companyProposal: { name, employmentType: 'Full-time' },
      outcome: 'Not selected', campus: 'Off campus', graduationYear: 2027, role: 'Engineer',
      body: 'My technical interview covered software design. I explained a project and talked through the tradeoffs.' };
    await saveDraft(db, actor, { id, expectedVersion: 0, draft });
    await submit(db, actor, { id, expectedVersion: 1 });
  }));
  assert.equal((await db.doc('companyDirectory/current').get()).data()?.companies.length, 1);
  await Promise.all(submissions.map(([id]) => review(db, admin, { id, revision: 1, decision: 'approved', feedback: '' })));
  assert.equal((await db.doc('procedurePosts/approval-a').get()).data()?.companyKey, 'compact-alpha');
  assert.equal((await db.doc('procedurePosts/approval-b').get()).data()?.companyKey, 'compact-alpha');
  const data=companyDirectorySchema.parse((await db.doc('companyDirectory/current').get()).data());
  assert.equal(data.companies.length,3);
  assert(!JSON.stringify(data).includes('createdBy'));
  assert(!JSON.stringify(data).includes('directory-creator'));
  for(const row of data.companies)assert((await db.doc('procedureCompanies/'+row.key).get()).exists);
});
