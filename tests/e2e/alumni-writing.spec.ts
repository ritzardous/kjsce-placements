import { openEditorLeave } from './editor-leave-helper';
import {test,expect} from '@playwright/test';
import {initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';
import {initialProcedureDraft} from '../../shared/procedures';
import {signInGoogle} from './auth-helper';
const text='My interview started with a coding problem about arrays. Then we discussed SQL joins and my projects. Practising the basics and explaining trade-offs clearly helped me more than memorising answers.';

test('reviewed company aliases select one employer and retain batch-specific roles and CTC', async ({page}) => {
 await signInGoogle(page);
 await page.goto('/#procedures/contribute');
 const picker = page.getByRole('combobox', {name:'Company', exact:true});
 const details = page.getByRole('complementary', {name:'Selected company information'});
 const year = page.getByLabel('Batch year (graduation)', {exact:true});
 const role = page.getByLabel('Role', {exact:true});
 await picker.fill('Framatome Pvt. Ltd.');
 await expect(page.getByRole('option', {name:/Framatome.*2025.*2027/})).toHaveCount(1);
 await expect(page.getByRole('button', {name:/Add .*Framatome/})).toHaveCount(0);
 await picker.press('Enter');
 await year.fill('2025');
 await expect(details).toContainText('₹5.00 LPA');
 await expect(details).toContainText('Class of 2025');
 await expect(details).toContainText('No recorded role details');
 await year.fill('2027');
 await expect(details).toContainText('₹5.37 LPA');
 await expect(role).toHaveValue('Graduate Engineer Trainee');
 await page.getByText('Framatome · Change company', {exact:true}).click();
 await picker.fill('IKS');
 await expect(page.getByRole('option', {name:/IKS Health.*2026.*2027/})).toHaveCount(1);
 await expect(page.getByRole('button', {name:/Add .*IKS/})).toHaveCount(0);
 await page.getByRole('option', {name:/IKS Health/}).click();
 await expect(details).toContainText('Class of 2027');
 const recordedRoles = details.getByRole('list', {name:'Recorded roles'});
 await expect(recordedRoles.getByRole('listitem').filter({hasText:'Tech Engineer'})).toContainText('₹8.00 LPA');
 await expect(recordedRoles.getByRole('listitem').filter({hasText:'Business Analyst'})).toContainText('₹8.00 LPA');
 await year.fill('2026');
 await expect(details).toContainText('Class of 2026');
 await expect(role).toHaveValue('AI-ML / Data Science Engineer');
 await expect(details).toContainText('₹8.00 LPA');
 await expect(recordedRoles).not.toContainText('Business Analyst');
 await page.goto('/#procedures/company?company=iks');
 await expect(page.getByRole('heading', {name:'IKS Health experiences', exact:true})).toBeVisible();
});

test('a company invitation survives sign-in and accepts writing with only the required interview details',async({page},info)=>{
 await page.goto('/#procedures/contribute?company=barclays&name=Barclays');
 await expect(page.getByRole('heading',{name:'Share your Barclays experience.'})).toBeVisible();
 await expect(page.locator('.opportunity-index')).toHaveCount(0);
 await signInGoogle(page,false);
 await expect(page).toHaveURL(/company=barclays/);
 await expect(page.locator('.studio-doc-title')).toHaveText('Barclays experience');
 await expect(page.locator('#procedure-companyKey')).toHaveValue('Barclays');
 await expect(page.locator('.studio-optional')).not.toHaveAttribute('open','');
 await expect(page.locator('.mobile-app-nav')).toHaveCount(0);
 const body=page.getByRole('textbox',{name:'Your experience',exact:true});
 await expect(body).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 if(info.project.name==='desktop') expect((await body.boundingBox())!.width).toBeGreaterThan(600);
 await expect(page.locator('.studio-layout')).toHaveCSS('display','block');
 await page.getByLabel('Recruitment route',{exact:true}).selectOption('On campus');
 await page.getByLabel('Batch year (graduation)',{exact:true}).fill('2025');
 await expect(page.locator('#procedure-role')).toHaveValue('Technology Trainee');
 await expect(page.locator('.writing-company-context')).toContainText('Class of 2025');
 await expect(page.locator('.writing-company-context img')).toBeVisible();
 await expect(page.locator('.studio-save-status')).toHaveText('Saved',{timeout:20000});
 await body.fill(text);
 await expect(page.locator('.studio-save-status')).toHaveText('Saved',{timeout:20000});
 expect(await body.evaluate((e:HTMLElement)=>e.scrollHeight<=e.clientHeight+2)).toBe(true);
 await page.getByRole('button',{name:'Preview',exact:true}).click();
 await expect(page.locator('.procedure-reader-preview')).toContainText(text);
 await page.getByRole('button',{name:'Continue writing',exact:true}).click();
 await expect(body).toHaveText(text);
 await page.screenshot({path:'artifacts/alumni-editor-'+info.project.name+'.png',fullPage:true});
 await page.getByRole('button',{name:'Switch to dark mode'}).click();
 const title=page.getByLabel('Experience title (optional)',{exact:true});await title.focus();await expect(title).toHaveCSS('outline-style','none');
 await page.screenshot({path:'artifacts/alumni-editor-dark-'+info.project.name+'.png',fullPage:true});
 await expect(page.locator('html')).not.toHaveClass(/\btheme-transitioning\b/);
 const phone = await page.evaluate(() => matchMedia('(max-width: 720px)').matches);
 await expect(page.getByRole('button',{name:'Cancel & back',exact:true})).toHaveCount(phone ? 1 : 0);
 await expect(page.getByRole('button',{name:'Save & close',exact:true})).toHaveCount(phone ? 1 : 0);
 await expect(page.getByRole('button',{name:/^Hold to submit/})).toHaveCount(phone ? 2 : 1);
 const submit = page.getByRole('button',{name:'Hold to submit for review',exact:true});
 await submit.focus();
 await page.keyboard.down('Space');
 await expect(submit).toHaveAttribute('data-holding','true');
 await expect(submit.locator('svg')).toHaveCount(0);
 expect(await submit.evaluate(button => getComputedStyle(button, '::before').transitionDuration)).toBe('1.2s');
 await page.keyboard.up('Space');
 await expect(submit).toHaveAttribute('data-holding','false');
 await expect(body).toHaveText(text);
 await submit.press('Space', { delay: 1300 });
 await expect(page.getByRole('heading',{name:'Pending approval',exact:true})).toBeVisible({timeout:15000});
 await expect(page.locator('.studio-submission')).toContainText(text);
});

test('company invitation controls allow inviting alumni with a manual-copy fallback',async({page})=>{
 const uid=await signInGoogle(page);
 await page.goto('/#2026/company/barclays');await expect(page.getByRole('heading',{name:'Barclays',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Invite an alum',exact:true})).toBeVisible();
 await page.locator('.company-detail-actions').screenshot({path:'artifacts/company-invite-'+test.info().project.name+'.png'});await page.goto('/#procedures/company?company=barclays');
 await expect(page.getByRole('button',{name:'Invite an alum',exact:true})).toBeVisible();
 await page.evaluate(()=>{Object.defineProperty(navigator,'share',{value:undefined,configurable:true});Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw new Error('Clipboard unavailable');}},configurable:true});});
 await page.getByRole('button',{name:'Invite an alum',exact:true}).click();
 const value=await page.getByRole('textbox',{name:'Experience invitation message'}).inputValue();
 expect(value).toContain('Could you share your Barclays interview experience on placd.xyz?');
 const url=value.split('\n\n').at(-1)!;
 expect(new URL(url).hash).toMatch(/^#procedures\/contribute\?company=barclays&name=Barclays$/);
 await page.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{value:{writeText:async(text:string)=>{sessionStorage.setItem('test-invitation',text);}},configurable:true});});
 await page.getByRole('button',{name:'Invite an alum',exact:true}).click();
 await expect(page.getByRole('status').filter({hasText:'Message and link copied'})).toBeVisible();
 expect(await page.evaluate(()=>sessionStorage.getItem('test-invitation'))).toBe(value);
 await expect(page.getByRole('textbox',{name:'Experience invitation message'})).toHaveCount(0);
 await page.evaluate(()=>{Object.defineProperty(navigator,'share',{value:async(data:ShareData)=>{sessionStorage.setItem('test-native-invitation',JSON.stringify(data));},configurable:true});});
 await page.getByRole('button',{name:'Invite an alum',exact:true}).click();
 const shared=JSON.parse((await page.evaluate(()=>sessionStorage.getItem('test-native-invitation')))!);
 if(test.info().project.name==='mobile'){expect(shared.text).toBe(value.split('\n\n')[0]);expect(shared.url).toBe(url);}
 else{expect(shared.text).toBe(value);expect(shared.url).toBeUndefined();}
});

test('different company invitations do not reuse another company’s writing',async({page})=>{
 await signInGoogle(page);await page.goto('/#procedures/contribute?company=barclays&name=Barclays');
 await page.getByRole('textbox',{name:'Your experience',exact:true}).fill(text);
 await expect(page.locator('.studio-save-status')).toHaveText('Saved',{timeout:20000});
 await page.goto('/#procedures/contribute?company=oracle&name=Oracle');
 await expect(page.locator('.studio-doc-title')).toHaveText('Oracle experience');
 await expect(page.getByRole('textbox',{name:'Your experience',exact:true})).toHaveText('');
});

test('the phone document grows with writing and optional details stay optional',async({page})=>{
 await signInGoogle(page);await page.goto('/#procedures/contribute?company=barclays&name=Barclays');
 const body=page.getByRole('textbox',{name:'Your experience',exact:true});
 await body.fill(text.repeat(12));
 expect((await body.boundingBox())!.height).toBeGreaterThan(600);
 expect(await body.evaluate((e:HTMLElement)=>e.scrollHeight<=e.clientHeight+2)).toBe(true);
 await body.fill(text);await expect(page.locator('.studio-save-status')).toHaveText('Saved',{timeout:20000});
 await page.locator('.studio-optional>summary').click();
 await expect(page.getByRole('spinbutton',{name:'Year you appeared',exact:true})).toHaveValue('');
 await page.getByRole('spinbutton',{name:'Year you appeared',exact:true}).fill('2025');
 await page.getByRole('combobox',{name:'Recruitment route',exact:true}).selectOption('On campus');
 await page.getByRole('button',{name:'Save now',exact:true}).click();
 await expect(page.locator('.studio-save-status')).toHaveText('Saved',{timeout:20000});
 await page.getByRole('button',{name:'Preview',exact:true}).click();
 await expect(page.locator('.studio-preview-kicker')).toContainText('2025');
 await expect(page.locator('.studio-preview-kicker')).toContainText('On campus');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('company roles offer a choice and custom roles survive batch changes and reload',async({page})=>{
 await signInGoogle(page);await page.goto('/#procedures/contribute?company=ey&name=EY');
 await expect(page.locator('.writing-company-context')).toContainText('Class of 2026');
 const role=page.getByLabel('Role',{exact:true});await expect(role).toBeEnabled();
 expect(await role.locator('option').count()).toBeGreaterThan(3);
 await role.selectOption({index:1});await expect(page.locator('.writing-company-context')).toContainText('highest recorded for this role');
 await role.selectOption('__custom__');await page.getByLabel('Custom role',{exact:true}).fill('Alumni custom role');
 await page.getByLabel('Batch year (graduation)',{exact:true}).fill('2027');await expect(page.getByLabel('Custom role',{exact:true})).toHaveValue('Alumni custom role');
 await page.getByLabel('Recruitment route',{exact:true}).selectOption('Off campus');await page.getByRole('button',{name:'Save now',exact:true}).click();
 await expect(page.locator('.studio-save-status')).toHaveText('Saved',{timeout:20000});await page.reload();
 await expect(page.getByLabel('Custom role',{exact:true})).toHaveValue('Alumni custom role');await expect(page.getByLabel('Batch year (graduation)',{exact:true})).toHaveValue('2027');
 await expect(page.locator('.writing-company-context')).toContainText('Class of 2026');await expect(page.locator('.writing-company-context')).toContainText('CTC not recorded');
});

test('clear is visible and cancelling removes a new autosaved draft and device copies',async({page})=>{
 const uid=await signInGoogle(page);await page.goto('/#procedures/contribute?company=barclays&name=Barclays');
 const body=page.getByRole('textbox',{name:'Your experience',exact:true});await body.fill(text);
 await page.getByLabel('Recruitment route',{exact:true}).selectOption('Off campus');await page.getByLabel('Batch year (graduation)',{exact:true}).fill('2026');await expect(page.locator('#procedure-role')).toHaveValue('Graduate Technology Trainee');
 await page.getByLabel('Experience title (optional)',{exact:true}).fill('Reset this title');
 await page.locator('.studio-optional>summary').click();await page.getByLabel('Year you appeared',{exact:true}).fill('2025');await page.getByLabel('Short summary (optional)',{exact:true}).fill('Reset this summary');await page.locator('.procedure-rounds label').filter({hasText:/^Coding$/}).click();await page.getByLabel('Coverage',{exact:true}).selectOption('Full');await page.getByLabel('Did you get selected?',{exact:true}).selectOption('Selected');await page.getByLabel('Public name',{exact:true}).selectOption('custom');await page.getByLabel('Custom public name',{exact:true}).fill('Reset this name');
 await expect(page.locator('.studio-save-status')).toHaveText('Saved',{timeout:20000});
 const id=new URLSearchParams(page.url().split('?')[1]).get('draft')!;
 await page.getByRole('button',{name:'Clear',exact:true}).click();await page.getByRole('dialog',{name:'Clear your writing?'}).getByRole('button',{name:'Clear writing',exact:true}).click();
 await expect(body).toHaveText('');await expect(page.locator('#procedure-companyKey')).toHaveValue('Barclays');
 await expect(page.getByLabel('Experience title (optional)',{exact:true})).toHaveValue('');await expect(page.getByLabel('Year you appeared',{exact:true})).toHaveValue('');await expect(page.getByLabel('Short summary (optional)',{exact:true})).toHaveValue('');await expect(page.getByRole('checkbox',{name:'Coding',exact:true})).not.toBeChecked();await expect(page.getByLabel('Coverage',{exact:true})).toHaveValue('Not specified');await expect(page.getByLabel('Did you get selected?',{exact:true})).toHaveValue('Not specified');await expect(page.getByLabel('Recruitment route',{exact:true})).toHaveValue('Off campus');await expect(page.getByLabel('Batch year (graduation)',{exact:true})).toHaveValue('2026');await expect(page.locator('#procedure-role')).toHaveValue('Graduate Technology Trainee');await expect(page.getByLabel('Public name',{exact:true})).toHaveValue('anonymous');await expect(page.getByLabel('Custom public name',{exact:true})).toHaveCount(0);
 await body.fill(text);
 const leave = await openEditorLeave(page, 'discard');
 if (await page.evaluate(() => innerWidth > 720)) {
   const dialog = page.getByRole('dialog', { name: 'Save your draft before leaving?' });
   const buttons = await dialog.getByRole('button').all();
   expect(buttons).toHaveLength(3);
   const rows = await Promise.all(buttons.map(async button => (await button.boundingBox())!.y));
   expect(new Set(rows).size).toBe(1);
 }
 await leave.stay!.click();
 await expect(body).toContainText(text);
 await (await openEditorLeave(page, 'discard')).confirm.click();
 await expect(page).toHaveURL(/#procedures(?:\/contributions)?$/,{timeout:20000});
 const db=getFirestore(initializeApp({projectId:'demo-placementstats'},'cancel-new-'+crypto.randomUUID()));const record=(await db.doc(`procedureSubmissions/${id}`).get()).data()!;
 expect(record.deleted).toBe(true);expect(record.draft).toBeUndefined();
 expect(await page.evaluate(({uid,id})=>Object.keys(localStorage).filter(key=>key.startsWith('procedure-backup:'+uid+':')).some(key=>JSON.parse(localStorage.getItem(key)||'{}').id===id),{uid,id})).toBe(false);
 await page.goto('/#procedures/contribute?company=barclays&name=Barclays');await expect(body).toHaveText('');
});

test('cancel restores an existing draft and never deletes its published experience',async({page})=>{
 const uid=await signInGoogle(page),id=crypto.randomUUID(),db=getFirestore(initializeApp({projectId:'demo-placementstats'},'cancel-existing-'+crypto.randomUUID()));
 const original={...initialProcedureDraft(),companyKey:'barclays',body:text,role:'Graduate Technology Trainee',graduationYear:2026,campus:'On campus'};
 await db.doc(`procedureSubmissions/${id}`).set({ownerUid:uid,draft:original,draftVersion:1,revision:1,status:'approved',feedback:'',hasPublished:true,updatedAt:Date.now()});
 await db.doc(`procedurePosts/${id}`).set({...original,id,authorUid:uid,published:true,publishedAt:Date.now(),companyName:'Barclays',authorName:'Contributor',revision:1,score:0,upvotes:0,downvotes:0});
 await page.goto('/#procedures/contribute?draft='+id);const body=page.getByRole('textbox',{name:'Your experience',exact:true});await expect(body).toHaveText(text);
 await body.click();await body.press('ControlOrMeta+a');await page.keyboard.insertText('Replacement writing that must be discarded rather than kept in the account.');
 await expect(page.locator('.studio-save-status')).toHaveText('Saved',{timeout:20000});
 await (await openEditorLeave(page, 'discard')).confirm.click();
 await expect(page).toHaveURL(/#procedures(?:\/contributions)?$/,{timeout:20000});
 expect((await db.doc(`procedureSubmissions/${id}`).get()).data()!.draft.body).toBe(text);
 const post=(await db.doc(`procedurePosts/${id}`).get()).data()!;expect(post.published).toBe(true);expect(post.body).toBe(text);
});
