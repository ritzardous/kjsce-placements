import type { Page } from '@playwright/test';

export async function openEditorLeave(page: Page, action: 'save' | 'discard') {
  if (await page.evaluate(() => !matchMedia('(max-width: 720px)').matches)) {
    await page.locator('.studio-masthead .procedure-back-link').click();
    const dialog = page.getByRole('dialog', { name: 'Save your draft before leaving?' });
    return {
      confirm: dialog.getByRole('button', { name: action === 'save' ? 'Save draft and leave' : 'Leave without saving', exact: true }),
      stay: dialog.getByRole('button', { name: 'Keep writing', exact: true }),
    };
  }
  if (action === 'save') return { confirm: page.getByRole('button', { name: 'Save & close', exact: true }) };
  await page.getByRole('button', { name: 'Cancel & back', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Discard changes and go back?' });
  return {
    confirm: dialog.getByRole('button', { name: 'Discard & go back', exact: true }),
    stay: dialog.getByRole('button', { name: 'Cancel', exact: true }),
  };
}
