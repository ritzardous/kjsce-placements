import { test, expect } from '@playwright/test';
import { signInGoogle } from './auth-helper';
import { readFileSync } from 'node:fs';
import { batch2026, datasetSchema } from '../../shared/dataset';
import { buildStatistics, combineAptiaResults } from '../../shared/statistics';

const dataset = datasetSchema.parse(JSON.parse(readFileSync('data/placements-2026.json', 'utf8')));
const payload = { metadata: dataset.metadata, statistics: buildStatistics(dataset, batch2026) };
async function chooseSection(page: import('@playwright/test').Page, name: string) {
 const views:Record<string,string>={'Candidates & Roles':'Candidates & roles','Timeline':'Hiring timeline','Insights':'Insights'};
 const section=views[name]?'Career explorer':name;
 const quick=page.getByRole('navigation',{name:'Quick navigation'});
 if(await quick.isVisible()) {await quick.getByRole('button',{name:'Statistics',exact:true}).click();await page.getByRole('dialog').getByRole('link',{name:section,exact:true}).click();}
 else await page.getByRole('navigation',{name:'Dashboard',exact:true}).getByRole('link',{name:section,exact:true}).click();
 if(views[name])await page.getByRole('navigation',{name:'Career explorer views'}).getByRole('link',{name:views[name],exact:true}).click();
}
async function chooseBatch(page:import('@playwright/test').Page,year:number) {
 await page.getByRole('link',{name:'Go to the year selection',exact:true}).click();
 await page.getByRole('link',{name:new RegExp(`Class of ${year}`)}).click();
}

test.beforeEach(async ({ page }) => {
  if (process.env.E2E_FIREBASE !== 'true') throw new Error('Run npm run test:firebase for isolated seeded Firestore/Auth emulator tests.');
  await signInGoogle(page);
});

test('desktop Companies explains header sorting once and puts Back at the left', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop', 'Desktop table and workspace header');
  await page.goto('/#overview');
  await chooseSection(page, 'Companies');
  await expect(page.getByRole('combobox', {name:'Sort by',exact:true})).toBeHidden();
  const tip = page.getByText('Sort by any column', { exact: false });
  await expect(tip).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Latest Result' })).toHaveAttribute('aria-sort', 'descending');
  const type = page.getByRole('columnheader', { name: 'Type' });
  await type.getByRole('button').click();
  await expect(type).toHaveAttribute('aria-sort', 'ascending');
  await expect(tip).toHaveCount(0);
  await type.getByRole('button').click();
  await expect(type).toHaveAttribute('aria-sort', 'descending');
  await expect(page.locator('.app-header .batch-back')).toHaveCount(0);
  await page.reload();
  await page.getByRole('link', { name: 'Class of 2026 overview', exact: true }).click();
  await expect(page.locator('main > .page-back')).toHaveAttribute('href', '#home');
  await expect(page).toHaveURL(/#overview$/);
  await chooseSection(page, 'Companies');
  await expect(tip).toHaveCount(0);
});

test('mobile Companies fits filters on one row and sorts in either direction', async ({ page }) => {
  test.skip(test.info().project.name !== 'mobile', 'Phone sorting control');
  await page.setViewportSize({width:320,height:844});
  await page.goto('/#companies');
  const sort = page.getByRole('combobox', {name:'Sort by',exact:true});
  await expect(sort).toHaveValue('date:desc');
  await expect(sort.locator('option')).toHaveCount(14);
  const [typeBox, salaryBox, sortBox] = await page.getByRole('group', {name:'Company filters'}).getByRole('combobox').evaluateAll(elements =>
    elements.map(element => element.getBoundingClientRect().toJSON()));
  expect(Math.abs(typeBox.y - salaryBox.y)).toBeLessThan(1);
  expect(Math.abs(typeBox.width - salaryBox.width)).toBeLessThan(1);
  expect(sortBox.y).toBeGreaterThan(salaryBox.y + salaryBox.height);

  const firstCompany = page.locator('tbody tr').first().getByRole('link');
  const companies = combineAptiaResults(payload.statistics).companies;
  const highest = companies.reduce((best, company) => (company.highestCtc ?? -1) > (best.highestCtc ?? -1) ? company : best);
  await sort.selectOption('ctc:desc');
  await expect(firstCompany).toHaveText(highest.name);
  await sort.selectOption('ctc:asc');
  await expect(firstCompany).not.toHaveText(highest.name);
});

test('ongoing 2027 season stays explicit across routes, reload, refresh and year changes', async ({ page }) => {
  await page.goto('/#home');
  const yearCard=page.getByRole('link').filter({has:page.getByRole('heading',{name:'Class of 2027',exact:true})});
  await expect(yearCard.locator('.season-status')).toHaveText('Live');
  const status=yearCard.locator('.season-status');
  await expect(status).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
  await expect(status).toHaveCSS('border-top-width','0px');
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(status.locator('.season-status-mark')).toHaveCSS('animation-name','none');
  expect(await status.locator('.season-status-mark').evaluate(element=>getComputedStyle(element,'::after').animationName)).toBe('none');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.locator('.year-grid').screenshot({path:`artifacts/year-selector-${test.info().project.name}.png`});
  await yearCard.click();
  await expect(page).toHaveURL(/#2027\/overview$/);
  await expect(page.getByRole('heading', { name: /KJSCE '27/ })).toBeVisible();
  await expect(page.locator('.live-notice')).toContainText('Placements ongoing');
  await expect(page.locator('.live-notice')).toContainText('03 Dec 2026');
  await expect(page.locator('.live-notice')).not.toContainText('Available LinkedIn profiles');
  await expect(page.locator('.stat').filter({ hasText: 'Candidate selections recorded' }).locator('.stat-value')).toHaveText('173');
  await expect(page.locator('.stat').filter({ hasText: /Placement rate|UG students registered/ })).toHaveCount(0);
  await chooseSection(page,'Companies');
  await expect(page).toHaveURL(/#2027\/companies/);
  await page.getByRole('link', { name: 'Barclays', exact: true }).click();
  await expect(page).toHaveURL(/#2027\/company\/barclays/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Barclays', exact: true })).toBeVisible();
  await expect(page.locator('.live-notice')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Refresh latest published data' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Barclays', exact: true })).toBeVisible();
  await chooseBatch(page,2025);
  await expect(page.getByRole('heading', { name: /KJSCE '25/ })).toBeVisible();
  await expect(page.locator('.season-linkedin-note')).toHaveCount(0);
  await expect(page.locator('.live-notice')).toHaveCount(0);
  await chooseBatch(page,2026);
  await expect(page.getByRole('heading', { name: /KJSCE '26/ })).toBeVisible();
  await expect(page.locator('.live-badge')).toHaveCount(0);
});
test('year switching keeps 2025 links, refresh, missing data and campus filters isolated from 2026', async ({ page }) => {
  await page.goto('/#overview');
  await expect(page.getByRole('heading', { name: /Placement Statistics/ })).toBeVisible();
  await chooseBatch(page,2025);
  await expect(page.getByRole('heading', { name: /KJSCE '25/ })).toBeVisible();
  await expect(page.locator('.stat').filter({ hasText: 'Unique UG students placed' }).locator('.stat-value')).toHaveText('323');
  await expect(page.locator('.stat').filter({ hasText: 'Candidate selections recorded' }).locator('.stat-value')).toHaveText('360');
  await expect(page.locator('.stat').filter({ hasText: /Placement rate|UG students registered/ })).toHaveCount(0);
  await chooseSection(page,'Candidates & Roles');
  await expect(page).toHaveURL(/#2025\/explore/);
  await page.getByRole('combobox', { name: 'Campus status' }).selectOption('Off campus');
  await expect(page.locator('.result-count')).toHaveText('29 / 360');
  await page.getByRole('textbox', { name: 'Search candidates' }).fill('Gaurish');
  await expect(page.locator('.result-count')).toHaveText('1 / 360');
  await page.getByRole('link', { name: 'Google', exact: true }).click();
  await page.reload();
  await expect(page).toHaveURL(/#2025\/company\/google/);
  await expect(page.getByRole('heading', { name: 'Google', exact: true })).toBeVisible();
  await page.locator('.company-source-details summary').click();await expect(page.locator('.company-source-details')).toContainText('Off Campus Placement');
  await page.getByRole('link', { name: '← All Companies', exact: true }).click();
  await page.getByRole('textbox', { name: 'Search companies' }).fill('Goldman');
  await page.locator('tbody').getByRole('link', { name: 'Goldman Sachs', exact: true }).click();
  await expect(page.locator('.a-date').first()).toContainText('Not available');
  await expect(page.locator('.a-role').first()).toContainText('Role not provided');
  await chooseBatch(page,2026);
  await expect(page.getByRole('heading', { name: /KJSCE '26/ })).toBeVisible();
  await chooseSection(page,'Candidates & Roles');
  await expect(page.locator('.result-count')).toHaveText('311 / 311');
  const campus=page.getByRole('combobox', { name: 'Campus status' });
  await expect(campus).toHaveValue('ALL');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('2027 results through the December update remain available across all statistics sections', async ({page}) => {
  for(const section of ['overview','companies','branches','candidates','timeline','insights','explore']) {
    await page.goto('/#2027/'+section);
    await expect(page.locator('.live-notice')).toContainText('03 Dec 2026');
    await expect(page).toHaveURL(new RegExp('#2027/'+section));
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
  await page.goto('/#2027/companies');
  await page.getByRole('textbox',{name:'Search companies'}).fill('Framatome');
  await page.locator('tbody').getByRole('link',{name:'Framatome',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Framatome',exact:true})).toBeVisible();
  await expect(page.locator('.detail-stats')).toContainText('₹5.37L');
  await expect(page.locator('.detail-stats')).toContainText('04 Nov 2026');
  await page.locator('.company-source-details summary').click();
  await expect(page.locator('.company-source-details')).toContainText('27batch all placements till now.pdf');
  await page.goto('/#2027/company/iks-health');
  await expect(page.getByRole('heading',{name:'IKS Health',exact:true})).toBeVisible();
  await expect(page.getByRole('cell',{name:/^(?:Role\s+)?Tech Engineer$/})).toHaveCount(4);
  await expect(page.getByRole('cell',{name:/^(?:Role\s+)?Business Analyst$/})).toHaveCount(3);
  await page.goto('/#2027/candidates');
  await expect(page.locator('.result-count')).toHaveText('173 / 173');
  await page.getByRole('button',{name:'Next',exact:true}).click();
  await expect(page.getByText('Page 2 of 7')).toBeVisible();
});
test('overview renders legacy totals, chart series, and fits viewport', async ({ page }) => {
  await page.goto('/#overview');
  await expect(page.getByRole('heading', { name: /Placement Statistics/ })).toBeVisible();
  await expect(page.locator('.stat').filter({ hasText: 'Unique B.Tech students placed' }).locator('.stat-value')).toHaveText('299');
  await expect(page.locator('.stat').filter({ hasText: 'Candidate selections recorded' }).locator('.stat-value')).toHaveText('311');
  await expect(page.getByRole('button', { name: 'Unique students', exact: true })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Calculated unique students placed' })).toBeVisible();
  const segment = page.getByRole('img', { name: 'Company types' }).locator('.chart-segment').last();
  const ringWidth = await segment.evaluate(node => getComputedStyle(node).strokeWidth);
  const legendItem = page.getByRole('button', { name: /Other - Advertising/ });
  await expect(legendItem.locator('.chart-legend-icon')).toHaveCSS('color', await segment.evaluate(node => getComputedStyle(node).stroke));
  await expect(legendItem.locator('.legend-swatch')).toHaveCount(0);
  await legendItem.focus();
  await expect(segment).toHaveClass(/is-active/);
  await expect(segment).toHaveCSS('stroke-width', ringWidth);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
test('companies search, type and CTC filters work; old detail URLs load', async ({ page }) => {
  await page.goto('/#companies');
  await page.getByRole('textbox', { name: 'Search companies' }).fill('Barclays');
  await expect(page.locator('.result-count')).toHaveText(`1 / ${combineAptiaResults(payload.statistics).companies.length}`);
  if (test.info().project.name === 'mobile') {
    await expect(page.locator('tbody tr').first().locator('td:visible')).toHaveCount(3);
    await expect(page.locator('svg.mobile-statistics-hint')).toBeVisible();
    await page.getByRole('button', { name: 'Statistics', exact: true }).click();
    const sheet = page.getByRole('dialog');
    const sections = sheet.getByRole('navigation', { name: 'Statistics sections' });
    await expect(sections.locator('.mobile-section-icon svg')).toHaveCount(4);
    await expect(sections.getByRole('link', { name: 'Companies', exact: true })).toHaveAttribute('aria-current', 'page');
    await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  }
  await page.locator('tbody').getByRole('link', { name: 'Barclays', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Barclays', exact: true })).toBeVisible();
  if (test.info().project.name === 'mobile') {
    const candidate = page.locator('.announcement-block tbody tr').first();
    await expect(candidate).toHaveCSS('display', 'grid');
    const details = candidate.locator('.candidate-mobile-details');
    await expect(details).toContainText(/Roll \d+/);
    await expect(details.locator('svg')).toHaveCount(0);
    expect((await candidate.boundingBox())!.height).toBeLessThan(130);
  }
  await page.goBack();
  await expect(page.getByRole('textbox', { name: 'Search companies' })).toHaveValue('Barclays');
  await page.goForward();
  await page.reload();
  await expect(page.locator('.announcement-block')).toHaveCount(payload.statistics.companies.find(c => c.key === 'barclays')!.announcements.length);
  await page.goBack();
  await page.getByRole('textbox', { name: 'Search companies' }).fill('Barclays');
  await page.getByRole('combobox', { name: 'Salary range' }).selectOption('<5L');
  await expect(page.getByRole('heading', { name: 'No matches in the Class of 2026', exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Salary range' }).selectOption('ALL');
  await page.getByRole('combobox', { name: 'Company type' }).selectOption('IT');
  await expect(page.getByRole('heading', { name: 'No matches in the Class of 2026', exact: true })).toBeVisible();
});
test('company list page survives detail navigation and back links', async ({ page }) => {
  await page.goto('/#companies');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Page 2 of 4')).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Page 3 of 4')).toBeVisible();
  await expect(page).toHaveURL(/#companies\?page=3$/);
  const company = page.locator('tbody tr').first().getByRole('link').first();
  await company.click();
  await expect(page).toHaveURL(/#company\//);
  await page.getByRole('link', { name: '← All Companies', exact: true }).click();
  await expect(page).toHaveURL(/#companies\?page=3$/);
  await expect(page.getByText('Page 3 of 4')).toBeVisible();
  await page.locator('tbody tr').first().getByRole('link').first().click();
  await expect(page).toHaveURL(/#company\//);
  await page.goBack();
  await expect(page).toHaveURL(/#companies\?page=3$/);
  await expect(page.getByText('Page 3 of 4')).toBeVisible();
});
test('candidate search, role chips and pagination expose all selections', async ({ page }) => {
  await page.goto('/#candidates');
  await expect(page.locator('.result-count')).toHaveText('311 / 311');
  await expect(page.locator('tbody tr')).toHaveCount(25);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Page 2 of 13')).toBeVisible();
  await expect(page).toHaveURL(/#candidates\?page=2$/);
  await page.locator('tbody tr').first().getByRole('link').first().click();
  await expect(page).toHaveURL(/#company\//);
  await page.goBack();
  await expect(page).toHaveURL(/#candidates\?page=2$/);
  await expect(page.getByText('Page 2 of 13')).toBeVisible();
  await page.getByRole('textbox', { name: 'Search candidates' }).fill('16010122044');
  await expect(page.locator('tbody tr')).toHaveCount(payload.statistics.candidates.filter(c => c.roll === '16010122044').length);
  await page.locator('.role-chip').first().click();
  await expect(page.getByRole('textbox', { name: 'Search candidates' })).toHaveValue('');
  await expect(page.locator('.role-chip').first()).toHaveAttribute('aria-pressed', 'true');
});
test('branches, timeline and insights render without browser exceptions', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const path of ['/#branches/IT', '/#timeline', '/#insights', '/#company/not-found']) {
    await page.goto(path);
    if(path.includes('/#company/'))await expect(page.getByText('Company not found',{exact:true})).toBeVisible();
    else await expect(page.locator('.source-notes')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await expect(page.getByText('Company not found', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
test('selecting a branch on the branches view preserves scroll position', async ({ page }) => {
  await page.goto('/#2026/branches');
  await expect(page.locator('.branch-chip-row')).toBeVisible();
  await page.locator('.branch-chip-row').scrollIntoViewIfNeeded();
  const scrollBefore = await page.evaluate(() => window.scrollY);
  expect(scrollBefore).toBeGreaterThan(0);
  await page.locator('.branch-chip').filter({ hasText: 'IT' }).click();
  await expect(page).toHaveURL(/#2026\/branches\/IT$/);
  await expect(page.locator('h1.detail-name')).toHaveText('IT');
  const scrollAfter = await page.evaluate(() => window.scrollY);
  expect(Math.abs(scrollAfter - scrollBefore)).toBeLessThanOrEqual(40);
});
test('Firestore loading error displays retry and recovers using real emulator data', async ({ page }) => {
  await page.route(/\/src\/dashboard\/repository\.ts(?:\?t=\d+)?$/, route => route.fulfill({
    contentType: 'application/javascript',
    body: `export function watchDashboardVersion(){return () => {}; }
    export async function loadDashboard(year) {
      if (!window.retryEnabled) throw new Error('Temporary Firestore outage');
      const real = await import('/src/dashboard/repository.ts?retry-real');
      return real.loadDashboard(year);
    }`,
  }));
  await page.goto('/#overview');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Placement data unavailable' })).toBeVisible();
  await page.evaluate(() => { Object.assign(window, { retryEnabled: true }); });
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: /Placement Statistics/ })).toBeVisible();
});


test('company candidate LinkedIn links stay with the 2026 batch and missing profiles are clear',async({page})=>{
  await page.goto('/#company/barclays');
  await expect(page.getByRole('heading',{name:'Barclays',exact:true})).toBeVisible();
  const candidate=page.locator('tbody tr').filter({hasText:'16014022147'});
  const link=candidate.getByRole('link',{name:/Prithviraj.*LinkedIn/});
  await expect(link).toHaveAttribute('href','https://www.linkedin.com/in/prithviraj-sawant-boby/');
  await expect(link).toHaveAttribute('target','_blank');
  await expect(link).toHaveAttribute('rel','noopener noreferrer');
  await expect(page.locator('tbody tr').filter({hasText:'16010422073'}).getByText('Coming soon',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await candidate.scrollIntoViewIfNeeded();
  await page.screenshot({path:`artifacts/candidate-linkedin-${test.info().project.name}.png`});
  await page.goto('/#2025/company/barclays');
  await expect(page.getByRole('heading',{name:'Barclays',exact:true})).toBeVisible();
  await expect(page.locator('a.candidate-linkedin[href="https://www.linkedin.com/in/prithviraj-sawant-boby/"]')).toHaveCount(0);
  await expect(page.locator('a.candidate-linkedin').first()).toBeVisible();
});

test('source notes close across routes and campus labels stay inside company details', async ({page}) => {
  await page.goto('/#2025/overview');
  await page.locator('.source-notes summary').click();
  await expect(page.locator('.source-notes')).toHaveAttribute('open','');
  await chooseSection(page,'Companies');
  await expect(page.locator('.source-notes')).not.toHaveAttribute('open','');
  await page.getByRole('textbox',{name:'Search companies'}).fill('Goldman');
  await expect(page.locator('tbody')).not.toContainText('Off campus');
  await page.locator('tbody').getByRole('link',{name:'Goldman Sachs',exact:true}).click();
  await expect(page.locator('.detail-head')).toContainText('Off campus');
});
