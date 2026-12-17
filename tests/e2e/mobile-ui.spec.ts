import { test, expect, type Page } from '@playwright/test';
import { signInGoogle, openAccount } from './auth-helper';

async function fits(page: Page) {
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
}
test.beforeEach(()=>{if(process.env.E2E_FIREBASE!=='true')throw new Error('Use isolated emulators.');});

for(const width of [320,390,430]) {
  test(`phone navigation and layouts stay usable at ${width}px`,async({page},info)=>{
    test.skip(info.project.name!=='mobile','Phone layouts only');
    test.setTimeout(120000);
    await page.setViewportSize({width,height:844});
    await page.goto('/');
    await expect(page.getByRole('heading',{name:/Don’t prep/})).toBeVisible();
    await fits(page);
    await signInGoogle(page);
    const syncBadge = page.locator('.placement-data-sync');
    const syncDate = syncBadge.locator('time');
    await expect(syncDate).toHaveText(/\d{2} \w{3} \d{4}/);
    const badgeBox = (await syncBadge.boundingBox())!, dateBox = (await syncDate.boundingBox())!;
    expect(dateBox.x + dateBox.width).toBeLessThan(badgeBox.x + badgeBox.width);
    const quick=page.getByRole('navigation',{name:'Quick navigation'});
    await expect(quick).toBeVisible();
    for(const link of await quick.getByRole('link').all()) {
      const box=await link.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.width).toBeGreaterThanOrEqual(44);
    }
    await fits(page);
    await quick.getByRole('link',{name:'Experiences',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Company Procedures',exact:true})).toBeVisible();
    await expect(quick.getByRole('link',{name:'Experiences'})).toHaveAttribute('aria-current','page');
    const experienceSearch=page.getByRole('searchbox',{name:'Search companies',exact:true});
    await experienceSearch.focus();
    await expect(experienceSearch).toHaveCSS('outline-width','2px');
    await expect(experienceSearch).toHaveCSS('outline-offset','2px');
    await experienceSearch.blur();
    await fits(page);
    const views=page.getByRole('navigation',{name:'Company procedures views'});
    for(const link of await views.getByRole('link').all())expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    if(width===390)await page.screenshot({path:'artifacts/mobile-browse-refined.png',fullPage:false});
    await page.getByRole('link',{name:'Share an experience',exact:true}).click();
    const body=page.getByLabel('Your experience',{exact:true});
    await expect(body).toBeVisible();
    expect(await body.evaluate(el=>getComputedStyle(el).fontSize)).toBe('16px');
    await page.getByRole('combobox',{name:'Company',exact:true}).fill('Barclays');
    await page.getByRole('option',{name:/Barclays/}).click();
    await body.fill('I attended a coding round with arrays and SQL questions. Practise explaining your approach and review the fundamentals.');
    await page.getByRole('button',{name:'Preview',exact:true}).click();
    await expect(page.locator('.procedure-reader-preview')).toBeVisible();
    await fits(page);
    if(width===390){await page.locator('.procedure-composer').scrollIntoViewIfNeeded();await page.screenshot({path:'artifacts/mobile-editor-refined.png',fullPage:false});}
    await page.getByRole('button',{name:'Save now',exact:true}).click();
    await expect(page.getByRole('status')).toContainText('Saved');
    await openAccount(page);
    await expect(page.getByRole('heading',{name:'My Account',exact:true})).toBeVisible();
    await fits(page);
    for(const section of ['overview','companies','branches','candidates','timeline','insights','company/barclays']) {
      await page.goto(`/#2026/${section}`);
      await expect(page.locator('#main .hero, #main .detail-head, #main .section').first()).toBeVisible();
      await fits(page);
      if(section==='overview') {
        const chart=page.locator('#app .grid2 > div').filter({has:page.getByRole('heading',{name:'Company Mix · Unique companies',exact:true})});
        const geometry=await chart.evaluate(element=>{
          const card=element.getBoundingClientRect();
          const title=element.querySelector('h3')!.getBoundingClientRect();
          const svg=element.querySelector('.react-donut > svg')!.getBoundingClientRect();
          return {cardLeft:card.left,cardRight:card.right,titleLeft:title.left,titleRight:title.right,svgLeft:svg.left,svgRight:svg.right};
        });
        expect(geometry.titleLeft).toBeGreaterThanOrEqual(geometry.cardLeft);
        expect(geometry.titleRight).toBeLessThanOrEqual(geometry.cardRight);
        expect(geometry.svgLeft).toBeGreaterThanOrEqual(geometry.cardLeft);
        expect(geometry.svgRight).toBeLessThanOrEqual(geometry.cardRight);
      }
      if(section==='companies') {
        const companySearch=page.getByRole('textbox',{name:'Search companies',exact:true});
        await companySearch.focus();
        await expect(companySearch).toHaveCSS('outline-width','2px');
        await expect(companySearch).toHaveCSS('outline-offset','2px');
        await companySearch.blur();
      }
      await expect(page.getByRole('combobox',{name:'Placement year'})).toHaveCount(0);await expect(page.getByRole('navigation',{name:'App',exact:true})).not.toBeVisible();
      if(width===390&&section==='overview')await page.screenshot({path:'artifacts/mobile-statistics-refined.png',fullPage:false});
    }
    if (width === 390) {
      const dockHeight = (await quick.boundingBox())!.height;
      for (const theme of ['light', 'dark']) {
        const themeToggle = page.getByRole('button', { name: `Switch to ${theme} mode` });
        if (await themeToggle.count()) await themeToggle.click();
        for (const name of ['Account', 'Experiences', 'Statistics']) {
          await quick.getByRole('link', { name, exact: true }).click();
          const active = quick.getByRole(name === 'Statistics' ? 'button' : 'link', { name, exact: true });
          await expect(active).toHaveAttribute('aria-current', 'page');
          await expect(active).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
          expect((await quick.boundingBox())!.height).toBe(dockHeight);
          const indicator = quick.locator('.mobile-nav-switch');
          await expect.poll(async () => Math.abs((await indicator.boundingBox())!.x - (await active.boundingBox())!.x)).toBeLessThan(1);
        }
      }
    }
    await quick.getByRole('button',{name:'Statistics',exact:true}).click();
    const menu=page.getByRole('dialog');
    await expect(menu.getByRole('navigation',{name:'Statistics sections'}).getByRole('link')).toHaveCount(4);
    const back=menu.getByRole('link',{name:/All batches/});
    const sheetBounds=await menu.boundingBox(),backBounds=await back.boundingBox();
    expect(backBounds!.height).toBeGreaterThanOrEqual(44);
    expect(backBounds!.x).toBeGreaterThanOrEqual(sheetBounds!.x);
    expect(backBounds!.x+backBounds!.width).toBeLessThanOrEqual(sheetBounds!.x+sheetBounds!.width);
    await back.focus();
    // Touch focus need not draw a keyboard ring. Exercise actual keyboard navigation.
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(back).toBeFocused();
    await expect(back).toHaveCSS('outline-width','2px');
    await expect(back).toHaveCSS('outline-offset','2px');
    for(const link of await menu.getByRole('navigation',{name:'Statistics sections'}).getByRole('link').all())expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await menu.getByRole('link',{name:'Career explorer',exact:true}).click();
    await page.getByRole('navigation',{name:'Career explorer views'}).getByRole('link',{name:'Insights',exact:true}).click();
    await expect(page).toHaveURL(/#explore\/insights$/);
    await expect(menu).not.toBeVisible();
    await fits(page);
    const uid=await page.evaluate(`(async()=>{const {getFirebase}=await import('/src/lib/firebase.ts');return getFirebase().auth.currentUser.uid;})()`);
    const response=await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-api-key', {method:'POST',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({localId:uid,customAttributes:JSON.stringify({role:'admin'})})});
    expect(response.ok).toBe(true);
    await page.evaluate(`(async()=>{const {getFirebase}=await import('/src/lib/firebase.ts');await getFirebase().auth.currentUser.getIdToken(true);})()`);
    await page.goto('/#admin/procedures');
    await page.locator('.workspace-filter-panel > summary').click();
    await expect(page.getByLabel('Review company',{exact:true})).toBeVisible();
    await fits(page);
    if(width===390)await page.screenshot({path:'artifacts/mobile-admin-refined.png',fullPage:false});
  });
}
