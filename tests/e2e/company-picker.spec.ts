import {test,expect} from '@playwright/test';
test('the picker validates and proposes a missing company',async ({page})=>{
  await page.goto('/tests/fixtures/company-picker.html');
  const input=page.getByRole('combobox',{name:'Company',exact:true});
  await input.fill('Bad <name>');
  await page.getByRole('button',{name:/^Add /}).click();
  await expect(page.getByRole('alert')).toHaveText('Use a plain company name.');
  await input.fill('New Labs');
  await page.getByRole('button',{name:/^Add /}).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Proposed company: New Labs')).toBeVisible();
});
