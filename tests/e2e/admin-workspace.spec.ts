import {test,expect as baseExpect} from '@playwright/test';
import {initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {signInGoogle} from './auth-helper';
import {initialProcedureDraft} from '../../shared/procedures';
const expect=baseExpect.configure({timeout:20000});
const app=initializeApp({projectId:'demo-placementstats'},'admin-ui-tests'),db=getFirestore(app);
test.setTimeout(90000);
test.beforeEach(()=>{if(process.env.E2E_FIREBASE!=='true')throw Error('Emulators required');});
async function admin(page:import('@playwright/test').Page){const uid=await signInGoogle(page);await getAuth(app).setCustomUserClaims(uid,{role:'admin'});await page.evaluate(`(async()=>{const {getFirebase}=await import('/src/lib/firebase.ts');await getFirebase().auth.currentUser.getIdToken(true);})()`);return uid;}
async function contained(page:import('@playwright/test').Page){expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}

test('reader cannot open admin tools; administrator gets clear navigation and measured analytics',async({page},info)=>{
 await signInGoogle(page);await page.goto('/#admin/users');await expect(page.getByRole('alert').filter({hasText:'Admin access is required'})).toBeVisible();await expect(page.getByRole('button',{name:'Search users',exact:true})).toHaveCount(0);
 await getAuth(app).setCustomUserClaims(await page.evaluate(`(async()=>{const {getFirebase}=await import('/src/lib/firebase.ts');return getFirebase().auth.currentUser.uid;})()`),{role:'admin'});await page.evaluate(`(async()=>{const {getFirebase}=await import('/src/lib/firebase.ts');await getFirebase().auth.currentUser.getIdToken(true);})()`);
 await page.goto('/#admin');await expect(page.getByRole('heading',{name:'Needs attention',exact:true})).toBeVisible();const nav=page.getByRole('navigation',{name:'Administration',exact:true});await expect(nav.getByRole('link')).toHaveCount(7);await expect(nav.getByRole('link',{name:'Overview',exact:true})).toHaveAttribute('aria-current','page');
 await expect(page.getByRole('link',{name:/submissions awaiting review/})).toBeVisible();await page.screenshot({animations:'disabled',path:`artifacts/admin-overview-${info.project.name}.png`,fullPage:true});
 await nav.getByRole('link',{name:'Analytics',exact:true}).click();await expect(page.getByRole('heading',{name:'Submission activity',exact:true})).toBeVisible();await page.getByRole('combobox',{name:'Analytics period',exact:true}).selectOption('7');await expect(page.getByRole('img',{name:/Daily submissions over 7 days/})).toBeVisible();
 await page.getByRole('group',{name:'Chart metric'}).getByRole('button',{name:/approvals/i}).click();
 await expect(page.getByRole('img',{name:/Daily approvals over 7 days/})).toBeVisible();
 await expect(page.getByRole('slider',{name:'Inspect day'})).toBeVisible();
 for(const width of [320,390,768,1280]){await page.setViewportSize({width,height:900});await contained(page);}
 await nav.getByRole('link',{name:'Operations',exact:true}).click();await expect(page.getByRole('heading',{name:'Recent jobs',exact:true})).toBeVisible();await page.getByRole('button',{name:'Audit trail',exact:true}).click();await expect(page.getByRole('heading',{name:'Audit trail',exact:true})).toBeVisible();
});

test('user search and account changes have reasons, confirmations and audit links',async({page},info)=>{
 await admin(page);const uid=randomUUID(),email=`${uid}@example.test`;await getAuth(app).createUser({uid,email,displayName:'Long Account Name '.repeat(5),emailVerified:true});
 await page.goto('/#admin/users');await expect(page.getByRole('heading',{name:'New accounts by week'})).toBeVisible();
 await page.getByLabel('Find a user',{exact:true}).fill(email.slice(8,-5));
 await page.getByRole('button',{name:'Search users',exact:true}).click();
 await expect(page.getByRole('status').filter({hasText:/1 match among [0-9,]+ checked/})).toBeVisible();
 await page.getByRole('button',{name:new RegExp(email)}).click();const panel=page.getByRole('region',{name:'User details',exact:true});await expect(panel.getByText(uid,{exact:true})).toBeVisible();
 await expect(panel.getByText('Last token refresh',{exact:true})).toBeVisible();
 await expect(panel.getByText('Email verification',{exact:true})).toBeVisible();
 await expect(panel.getByRole('button',{name:'Suspend account',exact:true})).toBeDisabled();await panel.getByLabel('Reason for access change',{exact:true}).fill('Investigate reported account misuse');
 await page.screenshot({path:`artifacts/admin-user-${info.project.name}.png`,fullPage:true});await contained(page);
 await panel.getByRole('button',{name:'Suspend account',exact:true}).click();const confirm=page.getByRole('dialog',{name:'Suspend this account?',exact:true});await confirm.getByRole('button',{name:'Confirm access change',exact:true}).click();await expect(panel.getByRole('link',{name:'View audit record →',exact:true})).toBeVisible();expect((await getAuth(app).getUser(uid)).disabled).toBe(true);
 await panel.getByRole('link',{name:'View audit record →',exact:true}).click();await expect(page.getByText('user.suspend · succeeded',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Export displayed records',exact:true})).toBeEnabled();
});

test('source upload previews changes, stages privately and supports verified publication and rollback',async({page},info)=>{
 await admin(page);const batch=info.project.name==='mobile'?2026:2025;const dataset=JSON.parse(await readFile(`data/placements-${batch}.json`,'utf8'));dataset.metadata.adminUiTest=randomUUID();
 await page.goto('/#admin/data');await page.getByText('Advanced tools',{exact:true}).click();await page.getByRole('combobox',{name:'Batch year',exact:true}).selectOption(String(batch));await page.getByLabel('Placement source JSON',{exact:true}).setInputFiles({name:`reviewed-${batch}.json`,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(dataset))});await page.getByLabel('Import reason',{exact:true}).fill('Review updated source publication');await page.getByRole('button',{name:'Upload and validate',exact:true}).click();const job=page.getByRole('region',{name:'Job details',exact:true});await expect(job.getByRole('heading',{name:'Publication preview',exact:true})).toBeVisible();await job.getByRole('button',{name:'Prepare publication',exact:true}).click();await expect(job.getByText('ready',{exact:true})).toBeVisible({timeout:60000});
 expect(await job.locator('.admin-preview table').evaluate(table=>table.scrollWidth<=table.parentElement!.clientWidth+1)).toBe(true);await job.locator('.admin-preview').screenshot({animations:'disabled',path:'artifacts/admin-preview-'+info.project.name+'.png'});
 await job.getByRole('textbox',{name:'Publication title',exact:true}).fill('Approve the reviewed import preview');await job.getByRole('button',{name:'Publish this version',exact:true}).click();await page.getByRole('dialog',{name:`Publish batch ${batch}?`,exact:true}).getByRole('button',{name:'Publish statistics',exact:true}).click();await expect(job.getByText('published',{exact:true})).toBeVisible();
 await job.getByRole('textbox',{name:'Reason for rollback',exact:true}).fill('Restore the preceding verified data');await job.getByRole('button',{name:'Roll back publication',exact:true}).click();await page.getByRole('dialog',{name:`Restore the previous batch ${batch} version?`,exact:true}).getByRole('button',{name:'Restore previous version',exact:true}).click();await expect(job.getByText('rolled back',{exact:true})).toBeVisible();await contained(page);await page.screenshot({path:`artifacts/admin-publication-${info.project.name}.png`,fullPage:true});
});

test('moderation case links preserve feedback between admin sections and decisions lead to audit history',async({page})=>{
 await admin(page);const id=randomUUID(),draft={...initialProcedureDraft(),companyKey:'barclays',title:'Admin case navigation',body:'I attended a technical interview and explained the design and testing of my project.'};
 await db.doc(`procedureSubmissions/${id}`).set({ownerUid:'case-owner',draft,companyName:'Barclays',draftVersion:1,revision:1,status:'pending',hasPublished:false,feedback:'',updatedAt:Date.now()});await db.doc(`procedureSubmissions/${id}/revisions/1`).set({...draft,companyName:'Barclays',authorUid:'case-owner',authorName:'Contributor',revision:1,submittedAt:Date.now()});
 await page.goto(`/#admin/procedures?case=${id}`);const feedback=page.getByRole('textbox',{name:'Review feedback / unpublish reason',exact:true});await feedback.fill('Please clarify the coding round format.');await page.getByRole('navigation',{name:'Administration',exact:true}).getByRole('link',{name:'Analytics',exact:true}).click();await page.goto(`/#admin/procedures?case=${id}`);await expect(feedback).toHaveValue('Please clarify the coding round format.');await page.getByRole('button',{name:'Request changes',exact:true}).click();await expect(page.getByRole('link',{name:'View audit record',exact:true})).toBeVisible();await page.getByRole('link',{name:'View audit record',exact:true}).click();await expect(page.getByText('changes_requested · succeeded',{exact:true})).toBeVisible();
});

test('submitted experiences expose direct approval and rejection with audited outcomes',async({page})=>{
 await admin(page);
 for(const decision of ['approved','rejected'] as const){
  const id=randomUUID(),ownerUid=`review-owner-${id}`,now=Date.now();
  const draft={...initialProcedureDraft(),companyKey:'barclays',title:'Recruitment experience',role:'Graduate Technology Trainee',graduationYear:2026,campus:'On campus',body:'I attended a technical interview and explained the design and testing of my project.'};
  await db.doc(`procedureSubmissions/${id}`).set({ownerUid,draft,companyName:'Barclays',draftVersion:1,revision:1,status:'pending',hasPublished:false,feedback:'',updatedAt:now});
  await db.doc(`procedureSubmissions/${id}/revisions/1`).set({...draft,companyName:'Barclays',authorUid:ownerUid,authorName:'Contributor',revision:1,submittedAt:now});
  await page.goto(`/#admin/procedures?case=${id}`);
  const approve=page.getByRole('button',{name:'Hold to approve',exact:true}),reject=page.getByRole('button',{name:'Reject',exact:true});
  await expect(approve).toBeVisible();await expect(approve).toBeEnabled();await expect(reject).toBeVisible();
  await expect(page.getByRole('button',{name:'More review decisions',exact:true})).toHaveCount(0);
  if(decision==='approved')await approve.press('Space', { delay: 1300 });
  else{
   await expect(reject).toBeDisabled();
   await page.getByRole('textbox',{name:'Review feedback / unpublish reason',exact:true}).fill('This submission does not describe a firsthand recruitment experience.');
   await reject.click();
   const confirmation=page.getByRole('dialog',{name:'Reject this submitted revision?',exact:true});
   await confirmation.getByRole('button',{name:'Cancel',exact:true}).click();
   expect((await db.doc(`procedureSubmissions/${id}`).get()).data()!.status).toBe('pending');
   await expect(reject).toBeFocused();await reject.click();
   await confirmation.getByRole('button',{name:'Confirm rejection',exact:true}).click();
  }
  await expect(page.getByRole('link',{name:'View audit record',exact:true})).toBeVisible();
  await expect.poll(async()=>(await db.doc(`procedureSubmissions/${id}`).get()).data()!.status).toBe(decision);
  expect((await db.doc(`procedurePosts/${id}`).get()).exists).toBe(decision==='approved');
  expect((await db.doc(`procedureModeration/${id}-1-reviewed`).get()).data()!.action).toBe(decision);
  expect((await db.doc(`procedureNotifications/${ownerUid}/items/${id}-1-reviewed`).get()).data()!.type).toBe(decision);
  await contained(page);
 }
});

test('quality scan previews reviewed aliases and runs a backed-up repair',async({page},info)=>{
 await admin(page);await db.doc('procedureCompanies/jp-morgan-chase-co').set({name:'JP Morgan Chase',years:[2026]});
 await page.goto('/#admin/data');await page.getByText('Advanced tools',{exact:true}).click();await page.getByRole('button',{name:'Start quality scan',exact:true}).click();let job=page.getByRole('region',{name:'Job details',exact:true});await job.getByRole('button',{name:'Run / resume job',exact:true}).click();await expect(job.getByText('completed',{exact:true})).toBeVisible({timeout:60000});
 await job.getByRole('button',{name:'Preview reviewed repair',exact:true}).click();await expect(job.getByText('jp-morgan-chase-co → jpmc',{exact:true})).toBeVisible();await job.getByLabel('Repair reason',{exact:true}).fill('Merge the reviewed JPMorgan company alias');await job.getByRole('button',{name:'Queue reviewed repair',exact:true}).click();await page.getByRole('dialog',{name:'Queue this company repair?',exact:true}).getByRole('button',{name:'Queue repair',exact:true}).click();await expect(job.getByRole('heading',{name:'Company repair',exact:true})).toBeVisible();await job.getByRole('button',{name:'Run / resume job',exact:true}).click();await expect(job.getByText('completed',{exact:true})).toBeVisible({timeout:60000});expect((await db.doc('procedureCompanies/jp-morgan-chase-co').get()).data()!.aliasOf).toBe('jpmc');await contained(page);await page.screenshot({animations:'disabled',path:'artifacts/admin-quality-'+info.project.name+'.png',fullPage:true});
});

test('keyboard navigation, user-panel focus return and dark compact layouts stay usable',async({page},info)=>{
 await page.emulateMedia({reducedMotion:'reduce'});const uid=await admin(page);await page.goto('/#admin/users');await page.getByLabel('Find a user',{exact:true}).fill(uid);await page.getByRole('button',{name:'Search users',exact:true}).focus();await page.keyboard.press('Enter');
 await expect(page.locator('.admin-record-list button')).toHaveCount(1);const row=page.locator('.admin-record-list button').filter({hasText:'Test Student'});await row.focus();await page.keyboard.press('Enter');const panel=page.getByRole('region',{name:'User details',exact:true});await expect(panel.getByRole('heading',{name:'Test Student',exact:true})).toBeFocused();await panel.getByRole('button',{name:'← Back to user results',exact:true}).focus();await page.keyboard.press('Enter');await expect(row).toBeFocused();
 await page.getByRole('button',{name:'Switch to dark mode',exact:true}).click();await expect(page.locator('html')).toHaveAttribute('data-theme','dark');await row.click();const contrast=await row.evaluate(button=>{const luminance=(rgb:string)=>{const values=rgb.match(/[0-9.]+/g)!.slice(0,3).map(Number).map(value=>{value/=255;return value<=.04045?value/12.92:((value+.055)/1.055)**2.4;});return values[0]*.2126+values[1]*.7152+values[2]*.0722;};const a=luminance(getComputedStyle(button.querySelector('strong')!).color),b=luminance(getComputedStyle(button).backgroundColor);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);});expect(contrast).toBeGreaterThanOrEqual(4.5);for(const width of [320,640,1280]){await page.setViewportSize({width,height:800});await contained(page);}await page.setViewportSize(info.project.name==='mobile'?{width:393,height:851}:{width:1280,height:800});await page.screenshot({animations:'disabled',path:'artifacts/admin-dark-'+info.project.name+'.png',fullPage:true});
});

test('saved LinkedIn profiles appear on the company page',async({page})=>{
  await admin(page);
  const dataset=await import('../../shared/dataset');
  const source=dataset.datasetSchema.parse(JSON.parse(await readFile('data/placements-2027.json','utf8')));
  const placement=source.placements.find(item=>item.candidates.length>0)!;
  const candidate=placement.candidates[0];
  const url='https://www.linkedin.com/in/emulator-test-'+randomUUID()+'/';
  await page.goto('/#admin/data');
  await page.getByText('Add or update a LinkedIn profile',{exact:true}).click();
  await page.getByRole('searchbox',{name:'Search candidate by name'}).fill(candidate.name);
  await page.getByRole('button',{name:new RegExp(candidate.roll_number)}).click();
  await page.getByRole('textbox',{name:'LinkedIn profile URL'}).fill(url);
  await page.getByRole('button',{name:'Save LinkedIn profile',exact:true}).click();
  await expect(page.getByText('LinkedIn profile saved.',{exact:true})).toBeVisible({timeout:75000});
  await page.goto('/#2027/company/'+encodeURIComponent(placement.company.normalized_name));
  const row=page.getByRole('row').filter({hasText:candidate.roll_number}).first();
  await expect(row.getByRole('link',{name:/LinkedIn/})).toHaveAttribute('href',url);
});
