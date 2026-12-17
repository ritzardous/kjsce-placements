import { test, expect as baseExpect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { signInGoogle } from './auth-helper';
const expect=baseExpect.configure({timeout:20000});
const app=initializeApp({projectId:'demo-placementstats'},'ux-browser-tests'),db=getFirestore(app);
test.beforeEach(()=>{if(process.env.E2E_FIREBASE!=='true')throw new Error('Emulators required.');});

test('new company details survive draft recovery and reach readers after approval', async ({ page, browser }) => {
  test.setTimeout(120_000);
  await signInGoogle(page);
  await page.goto('/#procedures/contribute');
  const name = 'Interview Labs ' + randomUUID(), key = name.toLowerCase().replaceAll(' ', '-');
  await page.getByRole('combobox', { name: 'Company', exact: true }).fill(name);
  await page.getByRole('button', { name: `Add “${name}”` }).click();
  const employment = page.getByLabel('Employment type');
  const outcome = page.getByLabel('Did you get selected?');
  const stipend = page.getByLabel('Monthly stipend (₹, optional)');
  await expect(employment).toBeFocused();
  const untypedCompensation = page.getByLabel('Stipend or CTC (optional)');
  await expect(untypedCompensation).toBeVisible();
  await expect(untypedCompensation).toBeDisabled();
  await employment.selectOption('Full-time');
  await expect(page.getByLabel('Annual CTC (₹ LPA, optional)')).toBeEnabled();
  await employment.selectOption('Internship');
  await stipend.fill('25000');
  for (const value of ['Selected', 'Result pending', 'Not selected']) {
    await outcome.selectOption(value);
    await expect(stipend).toBeVisible();
    await expect(stipend).toHaveValue('25000');
  }
  await expect(page.getByLabel(/company logo/i)).toHaveCount(0);
  await page.getByLabel('Recruitment route', { exact: true }).selectOption('Off campus');
  await page.getByLabel('Batch year (graduation)', { exact: true }).fill('2027');
  await page.getByLabel('Role', { exact: true }).fill('Engineering Intern');
  await page.getByLabel('Your experience', { exact: true }).fill('I explained my coding decisions and discussed the tradeoffs with the interviewers. Practising timed problems helped.');
  await page.getByRole('button', { name: 'Save now' }).click();
  await expect(page).toHaveURL(/draft=/);
  const id = new URLSearchParams(page.url().split('?')[1]).get('draft')!;
  await expect.poll(async () => (await db.doc(`procedureSubmissions/${id}`).get()).data()?.draft.companyProposal.compensation).toBe(25000);
  await page.reload();
  await expect(stipend).toHaveValue('25000');
  await expect(outcome).toHaveValue('Not selected');
  const submitLabel = await page.evaluate(() => matchMedia('(max-width: 720px)').matches)
    ? 'Hold to submit' : 'Hold to submit for review';
  await page.getByRole('button', { name: submitLabel, exact: true }).press('Space', { delay: 1300 });
  await expect(page.getByRole('heading', { name: 'Pending approval' })).toBeVisible();
  expect((await db.doc(`procedureCompanies/${key}`).get()).exists).toBe(false);
  expect((await db.doc(`procedurePosts/${id}`).get()).exists).toBe(false);
  const adminPage = await browser.newPage({ baseURL: new URL(page.url()).origin, viewport: page.viewportSize()! });
  try {
    const adminUid = await signInGoogle(adminPage);
    await getAuth(app).setCustomUserClaims(adminUid, { role: 'admin' });
    await adminPage.evaluate(`(async () => {
      const {getFirebase} = await import('/src/lib/firebase.ts');
      await getFirebase().auth.currentUser.getIdToken(true);
    })()`);
    await adminPage.goto(`/#admin/procedures?case=${id}`);
    await expect(adminPage.getByRole('heading', { name: 'Proposed company details' })).toBeVisible();
    const logoInput = adminPage.getByLabel('Upload company logo (optional)');
    await expect(logoInput).toBeVisible();
    const logoAtApproval = test.info().project.name === 'desktop';
    if (logoAtApproval) {
      await logoInput.setInputFiles('public/favicon-32x32.png');
      await expect(adminPage.getByRole('img', { name: 'Company logo preview' })).toBeVisible();
    }
    await adminPage.getByRole('button', { name: 'Hold to approve', exact: true }).press('Space', { delay: 1300 });
    await expect.poll(async () => (await db.doc(`procedurePosts/${id}`).get()).data()?.published).toBe(true);
    if (!logoAtApproval) {
      await adminPage.reload();
      await logoInput.setInputFiles('public/favicon-32x32.png');
      await expect(adminPage.getByRole('img', { name: 'Company logo preview' })).toBeVisible();
      await adminPage.getByRole('button', { name: 'Save company logo', exact: true }).click();
      await expect(adminPage.getByRole('img', { name: 'Published company logo' })).toBeVisible();
    }
  } finally {
    await adminPage.close();
  }
  expect((await db.doc(`procedureCompanies/${key}`).get()).exists).toBe(true);
  await page.goto(`/#procedures/${id}`);
  await expect(page.getByRole('heading', { name: name + ' experience' })).toBeVisible();
  await expect(page.locator('.reader-view .company-logo img')).toHaveAttribute('src', /^data:image\/webp;base64,/);
  await page.getByText('About this experience', { exact: true }).click();
  await expect(page.getByText(/₹25,000\/month stipend/)).toBeVisible();
});

test('navigation, field validation and device-copy discard are clear and keyboard accessible',async({page})=>{
  const uid=await signInGoogle(page);
  await page.goto('/#procedures');
  const navigation=page.getByRole('navigation',{name:'Company procedures views'});
  await expect(navigation.getByRole('link')).toHaveCount(3);
  await page.reload();
  const main=page.locator('#portal-main'),browse=navigation.getByRole('link',{name:'Browse experiences',exact:true});
  await expect(browse).toHaveAttribute('aria-current','page');
  await expect(main).toBeFocused();
  expect(await main.evaluate(element=>getComputedStyle(element).outlineStyle)).toBe('none');
  for(let step=0;step<8&&!await browse.evaluate(node=>node===document.activeElement);step++)await page.keyboard.press('Tab');
  await expect(browse).toBeFocused();
  expect(await browse.evaluate(element=>getComputedStyle(element).outlineStyle)).toBe('solid');
  await expect(page.getByRole('search',{name:'Find recruitment experiences'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Company Procedures',exact:true})).toBeVisible();
  await navigation.getByRole('link',{name:'My contributions',exact:true}).click();
  await expect(page).toHaveURL(/#procedures\/contributions/);
  await expect(page.locator('.account-details')).toHaveCount(0);
  await expect(navigation.getByRole('link',{name:'My contributions',exact:true})).toHaveAttribute('aria-current','page');
  await expect(page.getByRole('link',{name:'Share an experience',exact:false})).toHaveCount(1);
  await page.screenshot({path:`artifacts/ux-contributions-${test.info().project.name}.png`,fullPage:true});
  await page.getByRole('link',{name:'Share an experience',exact:false}).click();
  await expect(page.getByRole('heading',{level:1})).toHaveText('Share your experience');
  await expect(navigation).toHaveCount(0);
  await page.getByRole('button',{name:'Hold to submit for review',exact:true}).press('Space', { delay: 1300 });
  await expect(page.getByLabel('Company',{exact:true})).toBeFocused();
  await expect(page.getByLabel('Company',{exact:true})).toHaveAttribute('aria-invalid','true');
  await expect(page.getByRole('alert')).toContainText('Check these details');
  await page.getByRole('button',{name:/Your experience: Write at least/}).click();
  await expect(page.getByLabel('Your experience',{exact:true})).toBeFocused();
  await page.evaluate(account=>localStorage.setItem(`procedure-backup:${account}:new:ux-copy`,JSON.stringify({draft:{body:'A recoverable device-only draft',title:'Device-only copy'},updatedAt:Date.now()})),uid);
  await page.goto('/#procedures/contributions');
  await page.locator('.device-drafts > summary').click();
  await page.getByRole('button',{name:'Discard device copy',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Discard this device copy?'});
  await expect(dialog.getByRole('button',{name:'Cancel',exact:true})).toBeFocused();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:`artifacts/ux-confirmation-${test.info().project.name}.png`});
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await page.getByRole('button',{name:'Discard device copy',exact:true}).click();
  await dialog.getByRole('button',{name:'Discard copy',exact:true}).click();
  await expect(page.getByRole('link',{name:/Device-only copy/})).toHaveCount(0);
});

test('filter URLs survive reload and cancelled filter edits',async({page})=>{
  await signInGoogle(page);
  await page.goto('/#procedures?company=barclays&round=Coding&search=ux-filter&sort=helpful');
  await expect(page.getByRole('searchbox',{name:/Search companies|Search experiences/})).toHaveValue('ux-filter');
  await page.getByRole('button',{name:/More filters/}).click();
  const sheet=page.getByRole('dialog',{name:'Filter experiences'});
  await expect(sheet.getByLabel('Round',{exact:true})).toHaveValue('Coding');
  await expect(sheet.getByLabel('Sort',{exact:true})).toHaveValue('helpful');
  await expect(sheet.getByLabel('Company',{exact:true})).toHaveValue('barclays');
  await sheet.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.reload();
  await page.getByRole('button',{name:/More filters/}).click();
  await sheet.getByLabel('Round',{exact:true}).selectOption('');
  await sheet.getByRole('button',{name:'Apply filters'}).click();
  await expect(page).not.toHaveURL(/round=/);
  await page.getByRole('button',{name:/More filters/}).click();
  await sheet.getByRole('button',{name:'Reset filters'}).click();
  await sheet.getByRole('button',{name:'Apply filters'}).click();
  await page.getByRole('button',{name:'Clear search'}).click();
  await expect(page).toHaveURL(/#procedures$/);
});

test('unread notifications can be marked in place and the exact badge count updates',async({page})=>{
  const uid=await signInGoogle(page),ids=[randomUUID(),randomUUID()];
  // Isolate the manual batch action from the separately-tested 500ms auto-read timer.
  await page.clock.install();await page.clock.pauseAt(new Date());
  for(const [index,id] of ids.entries())await db.doc(`procedureNotifications/${uid}/items/${id}`).set({title:`UX review update ${index}`,message:'Your experience received review feedback.',submissionId:'ux-test',createdAt:Date.now()+index,read:false});
  await page.goto('/#procedures/notifications');
  await expect(page.getByRole('link',{name:'Notifications (2)',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Unread notifications',exact:true}).click();
  await expect(page.getByRole('heading',{name:/UX review update/})).toHaveCount(2);
  await page.locator('.notification-toolbar .action-disclosure > summary').click();
  await page.getByRole('button',{name:'Mark displayed notifications as read',exact:true}).click();
  await expect(page.getByRole('status')).toContainText('2 notifications marked as read');
  await expect(page.getByRole('heading',{name:/UX review update/})).toHaveCount(0);
  await expect(page.getByRole('link',{name:'Notifications',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'All notifications',exact:true}).click();
  await expect(page.getByRole('heading',{name:/UX review update/})).toHaveCount(2);
  await expect(page.locator('.procedure-badge').filter({hasText:'New'})).toHaveCount(0);
});


test('company choice updates the compact logo, roles and CTC context',async({page})=>{
  await signInGoogle(page);await page.goto('/#procedures/contribute');
  const picker=page.locator('#procedure-companyKey');
  await picker.fill('ACI Worldwide');await page.getByRole('option',{name:/ACI Worldwide/}).click();
  await expect(page.locator('.document-company>summary')).toContainText('ACI Worldwide');
  await expect(page.locator('.procedure-company-preview')).toContainText('ACI Worldwide');
  await page.locator('.document-company>summary').click();
  await picker.fill('Barclays');await page.getByRole('option',{name:/Barclays/}).click();
  await expect(page.locator('.studio-doc-title')).toHaveText('Barclays experience');
});

test('one company picker and a short writing flow keep extras optional',async({page})=>{
  await signInGoogle(page);
  await page.goto('/#procedures/contribute');
  const picker=page.locator('#procedure-companyKey');
  await expect(page.getByRole('searchbox',{name:'Find a company'})).toHaveCount(0);
  await expect(page.getByLabel('Experience title (optional)',{exact:true})).toBeVisible();
  await picker.fill('No such recruiter xyz');
  await expect(page.getByText('No matching company.')).toBeVisible();
  await picker.fill('Barclays');
  await picker.press('ArrowDown');
  await picker.press('Enter');
  await expect(picker).toHaveValue('Barclays');
  await expect(picker).toHaveAttribute('aria-expanded','false');
  await expect(page.locator('.document-company>summary')).toContainText('Barclays');
  await expect(page.locator('.studio-optional')).not.toHaveAttribute('open','');
  const body=page.getByLabel('Your experience',{exact:true});
  await expect(body).toHaveText('');
  await body.fill('I attended a technical interview about arrays and SQL. Practise explaining your project clearly and solving a few timed coding problems.');
  await body.evaluate(root=>{root.focus();const node=root.querySelector('p')!.firstChild!;const range=document.createRange();range.setStart(node,0);range.setEnd(node,10);getSelection()!.removeAllRanges();getSelection()!.addRange(range);document.dispatchEvent(new Event('selectionchange'));});
  await page.getByRole('button',{name:'Bold',exact:true}).click();
  await expect(body.locator('strong')).toHaveText('I attended');
  await page.getByRole('button',{name:'Preview',exact:true}).click();
  await expect(page.locator('.procedure-reader-preview strong')).toHaveText('I attended');
  await page.getByRole('button',{name:'Continue writing',exact:true}).click();
  await page.locator('summary').filter({hasText:'Optional details'}).click();
  await expect(page.getByLabel('Experience title (optional)',{exact:true})).toBeVisible();
  await page.getByLabel('Experience title (optional)',{exact:true}).fill('A short technical interview');
  await page.getByLabel('Public name',{exact:true}).selectOption('custom');
  await page.getByLabel('Custom public name',{exact:true}).fill('Campus Mentor');
  await page.getByRole('button',{name:'Save now',exact:true}).click();
  await expect(page.getByRole('status')).toContainText('Saved');
  await page.reload();
  await expect(picker).toHaveValue('Barclays');
  await expect(body).toContainText('timed coding problems');
  await expect(page.getByLabel('Experience title (optional)',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:`artifacts/procedure-simple-editor-${test.info().project.name}.png`,fullPage:true});
  await page.locator('summary').filter({hasText:'Optional details'}).click();
  await expect(page.getByLabel('Public name',{exact:true})).toHaveValue('custom');
  await expect(page.getByLabel('Custom public name',{exact:true})).toHaveValue('Campus Mentor');
  await page.getByLabel('Public name',{exact:true}).selectOption('anonymous');
  await expect(page.getByLabel('Custom public name',{exact:true})).not.toBeVisible();
});


test('account content management has clear actions and draft deletion cannot be undone by an old tab',async({page})=>{
 await signInGoogle(page);await page.goto('/#procedures/contribute');
 await page.locator('#procedure-companyKey').fill('Barclays');
 await page.getByRole('option',{name:/Barclays/}).click();
 await page.getByLabel('Your experience',{exact:true}).fill('My coding round included arrays, SQL queries and discussion about my final project. Prepare by practising timed questions.');
 await page.getByRole('button',{name:'Save now',exact:true}).click();
 await expect(page.getByRole('status')).toContainText('Saved');
 const id=new URLSearchParams(page.url().split('?')[1]).get('draft')!;
 await page.getByLabel('Recruitment route',{exact:true}).selectOption('On campus');
 await page.getByLabel('Batch year (graduation)',{exact:true}).fill('2026');
 await expect(page.locator('#procedure-role')).toHaveValue('Graduate Technology Trainee');
 await page.getByRole('button',{name:'Hold to submit for review',exact:true}).press('Space', { delay: 1300 });
 await expect(page.getByRole('heading',{name:'Pending approval',exact:true})).toBeVisible();
 await page.goto('/#procedures/contributions');
 await page.locator('.account-contributions .procedure-card .action-disclosure > summary').first().click();
 const withdraw=page.getByRole('button',{name:'Withdraw from review',exact:true});
 await expect(withdraw).toBeVisible();await withdraw.click();
 await page.getByRole('dialog').getByRole('button',{name:'Withdraw submission',exact:true}).click();
 await expect(page.locator('.account-contributions .procedure-feedback[role=status]')).toContainText('Submission withdrawn');
 await expect(withdraw).toHaveCount(0);

 await page.goto('/#account');
 await expect(page.getByRole('navigation',{name:'Manage your content'})).toBeVisible();
 await page.getByRole('link',{name:/My writing/}).click();
 const card=page.locator('.account-contributions .procedure-card').first();
 const menu=card.locator('.action-disclosure > summary');
 await menu.click();
 const button=page.getByRole('button',{name:'Delete experience',exact:true});
 expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await page.screenshot({path:`artifacts/account-content-management-${test.info().project.name}.png`,fullPage:true});
 await button.click();await page.getByRole('dialog',{name:'Permanently delete this experience?',exact:true}).getByRole('button',{name:'Cancel',exact:true}).click();
 await menu.click();await expect(button).toBeVisible();await button.click();await page.getByRole('dialog',{name:'Permanently delete this experience?',exact:true}).getByRole('button',{name:'Delete permanently',exact:true}).click();
 await expect(page.locator('.account-contributions .procedure-feedback[role=status]')).toContainText('Experience deleted');
 await expect(card).toHaveCount(0);
 await page.goto(`/#procedures/contribute?draft=${id}`);
 await expect(page.getByRole('alert')).toContainText('Draft not found');
});


test('phone advanced filters apply together and cancel leaves results unchanged',async({page},info)=>{
 test.skip(info.project.name!=='mobile','Phone filter sheet');
 await signInGoogle(page);await page.goto('/#procedures');
 const trigger=page.getByRole('button',{name:'More filters',exact:true});
 await trigger.click();const sheet=page.getByRole('dialog',{name:'Filter experiences'});
 await sheet.getByLabel('Coverage',{exact:true}).selectOption('Full');
 await sheet.getByLabel('Round',{exact:true}).selectOption('Coding');
 await expect(page).not.toHaveURL(/coverage=|round=/);
 await page.keyboard.press('Escape');await expect(sheet).not.toBeVisible();
 await trigger.click();await expect(sheet.getByLabel('Coverage',{exact:true})).toHaveValue('');
 await sheet.getByLabel('Coverage',{exact:true}).selectOption('Full');
 await sheet.getByLabel('Round',{exact:true}).selectOption('Coding');
 await sheet.getByLabel('Appearance year',{exact:true}).fill('2025');
 await sheet.getByRole('button',{name:'Apply filters',exact:true}).click();
 await expect(sheet).not.toBeVisible();await expect(page).toHaveURL(/coverage=Full/);await expect(page).toHaveURL(/round=Coding/);await expect(page).toHaveURL(/year=2025/);
 await expect(page.getByRole('button',{name:'More filters (3)',exact:true})).toBeFocused();
 await page.getByRole('button',{name:'More filters (3)',exact:true}).click();
 await sheet.getByRole('button',{name:'Reset filters',exact:true}).click();await expect(page).toHaveURL(/round=Coding/);
 await sheet.getByRole('button',{name:'Apply filters',exact:true}).click();await expect(page).not.toHaveURL(/coverage=|round=/);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
