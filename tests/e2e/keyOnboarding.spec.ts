import { expect, test } from '@playwright/test';
import { createVerifiedKey } from '../helpers/keyOnboarding';

test('setting up a recoverable key retains the legacy signing identity', async ({ page }, testInfo) => {
  await page.goto('/keys?hl=en');
  await page.getByTestId('cookie-reject-btn').click();
  await page.getByTestId('header-mode-toggle-advanced').click();
  await page.getByTestId('keygen-label').fill('Legacy Studio');
  await page.getByTestId('keygen-submit').click();
  const legacy = page.getByTestId('author-key-card').filter({ hasText: 'Legacy Studio' });
  await expect(legacy).toBeVisible();

  await page.getByTestId('header-mode-toggle-simple').click();
  await page.getByRole('button', { name: 'Create a new key with a backup' }).click();
  await createVerifiedKey(page, testInfo, 'Recoverable Studio');
  await page.getByTestId('header-mode-toggle-advanced').click();
  await page.reload();
  await expect(legacy).toBeVisible();
  await expect(page.getByTestId('author-key-card').filter({ hasText: 'Recoverable Studio' })).toBeVisible();
});
