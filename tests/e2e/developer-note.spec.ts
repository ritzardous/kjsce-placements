import {test,expect} from '@playwright/test';

test('developer note is public, navigable and honest about data practices', async ({page}) => {
  await page.goto('/#about');
  await expect(page.getByRole('heading',{name:'Good information should travel further.'})).toBeVisible();
  await expect(page.getByRole('link',{name:'a simple HTML page'})).toHaveAttribute('href','https://placementsatkjsce-26.vercel.app/');
  await expect(page.locator('#note-story')).toContainText('Class of 2027');
  await page.getByRole('navigation',{name:'About this project'}).getByRole('link',{name:'Privacy',exact:true}).click();
  await expect(page).toHaveURL(/#about\/privacy$/);
  await expect(page.getByRole('heading',{name:'2. Privacy and personal data',exact:true})).toBeInViewport();
  await expect(page.locator('#note-privacy')).toContainText('not a promise of complete erasure');
  await expect(page.locator('#note-contact a[href^="mailto:"]')).toHaveCount(3);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByRole('navigation',{name:'About this project'}).getByRole('link',{name:'Using the app'}).click();
  await expect(page.locator('#note-sources')).toContainText('independent student-built project');
  await expect(page.locator('#note-sources')).toContainText('do not imply affiliation');
});

test('footer opens the note and alumni card omits decorative clutter', async ({page}) => {
  await page.goto('/#landing');
  await expect(page.getByRole('heading',{name:'Don’t prep in the dark.',exact:true})).toBeVisible();
  await expect(page.locator('.lp-handoff-school .app-icon')).toHaveCount(0);
  await expect(page.locator('.lp-handoff-ticket-heading .app-icon')).toHaveCount(0);
  await expect(page.locator('.lp-handoff-top')).not.toContainText('Your college. Your alumni.');
  await page.getByRole('link',{name:'About this project'}).click();
  await expect(page).toHaveURL(/#about$/);
  await expect(page.getByRole('heading',{name:'Good information should travel further.'})).toBeVisible();
});

test('personal sections come first and the return link stays available throughout the note',async ({page})=>{
  await page.goto('/#about');
  await expect(page.getByRole('link',{name:'riteshjha.exe@gmail.com'})).toHaveAttribute('href','mailto:riteshjha.exe@gmail.com');
  await expect(page.getByRole('link',{name:'sakshamvarshney0701@gmail.com'})).toHaveAttribute('href','mailto:sakshamvarshney0701@gmail.com');
  await expect(page.getByRole('link',{name:'Explore the code on GitHub'})).toHaveAttribute('href','https://github.com/ritzardous/kjsce-placements');
  expect(await page.locator('.developer-note>section').evaluateAll(sections=>sections.map(s=>s.id))).toEqual(['note-story','note-contact','note-sources','note-privacy','note-terms']);
  const back=page.getByRole('link',{name:'Back to Placement Stats',exact:true});
  for(const id of ['note-story','note-contact','note-sources','note-privacy','note-terms']) {
    await page.locator('#'+id).scrollIntoViewIfNeeded();
    await expect(back).toBeInViewport();
    await expect(back).toHaveCSS('position','fixed');
  }
  await back.click();
  await expect(page).toHaveURL(/#landing$/);
});

test('feedback invitation is public, readable on phones and links to email and GitHub',async({page})=>{
  await page.goto('/#about/feedback');
  const section=page.locator('#note-contact');
  await expect(section.getByRole('heading',{name:'Hi, we’re Ritesh and Saksham.'})).toBeInViewport();
  const email=new URL((await section.getByRole('link',{name:'write to us both'}).getAttribute('href'))!);
  expect(email.protocol).toBe('mailto:');
  expect(email.pathname).toBe('riteshjha.exe@gmail.com,sakshamvarshney0701@gmail.com');
  await expect(section.getByRole('link',{name:'GitHub',exact:true})).toHaveAttribute('href','https://github.com/ritzardous/kjsce-placements/issues/new/choose');
  await expect(section.locator('.note-feedback-card,.note-feedback-stamp')).toHaveCount(0);
  await expect(page.locator('#note-feedback')).toHaveCount(0);
  expect((await page.locator('.developer-note').innerText()).match(/Ritesh (?:and|&) Saksham/g)).toHaveLength(1);
  await page.setViewportSize({width:320,height:740});
  for(const theme of ['light','dark']){
    await page.evaluate(value=>{localStorage.setItem('placement-theme',value);dispatchEvent(new StorageEvent('storage',{key:'placement-theme'}));},theme);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await section.screenshot({path:`artifacts/about-feedback-${theme}-${test.info().project.name}.png`});
  }
});

test('footer story invitation is aligned and easy to open',async ({page})=>{
  await page.goto('/#landing');
  const footer=page.locator('.product-footer');
  await footer.scrollIntoViewIfNeeded();
  const link=footer.getByRole('link',{name:'About this project'});
  await expect(link).toBeVisible();
  const a=await link.boundingBox(),b=await footer.boundingBox();
  expect(a!.height).toBeGreaterThanOrEqual(44);
  await expect(link).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
  if(page.viewportSize()!.width>980) {
    const links=await footer.getByRole('navigation',{name:'Project'}).boundingBox();
    expect(Math.abs(links!.x+links!.width/2-b!.x-b!.width/2)).toBeLessThan(2);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await link.click();
  await expect(page).toHaveURL(/#about$/);
});

test('about copy names source types and uses no em dashes',async({page})=>{
 await page.goto('/#about/sources');await expect(page.locator('#note-sources')).toBeVisible();
 await expect(page.locator('#note-sources')).toContainText('official T&PO emails');await expect(page.locator('#note-sources')).toContainText('college website');await expect(page.locator('#note-sources')).toContainText('unofficial web sources');
 await expect(page.locator('.developer-note-page')).not.toContainText('—');
 await expect(page.locator('.note-kicker')).toHaveCount(0);
 await expect(page.locator('#note-privacy')).toContainText('does not make those repository copies confidential');
 await expect(page.locator('#note-privacy')).toContainText('phased commencement');
 await expect(page.locator('#note-terms')).toContainText('Nothing in this notice excludes or limits a liability that applicable law prohibits excluding');
 await expect(page.locator('#note-privacy a[href*="c56ceae6"]')).toHaveCount(1);
 await page.setViewportSize({width:320,height:740});
 await page.goto('/#about');
 for(const section of ['sources','privacy','terms']) {
   await page.goto('/#about/'+section);
   await expect(page.locator('#note-'+section+' h2')).toBeInViewport();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   await expect(page.getByRole('link',{name:'Back to Placement Stats',exact:true})).toBeInViewport();
   await page.screenshot({path:`artifacts/legal-${section}-${test.info().project.name}.png`});
 }
 await page.locator('.note-header .theme-toggle').click();
 await expect(page.locator('html')).not.toHaveClass(/theme-transitioning/);
 await page.locator('#note-terms h2').scrollIntoViewIfNeeded();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:`artifacts/legal-dark-${test.info().project.name}.png`});
});
