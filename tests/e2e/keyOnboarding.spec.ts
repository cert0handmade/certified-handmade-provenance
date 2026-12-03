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

test('shows the value proposition and verification preview only before a key exists', async ({
  page,
}) => {
  await page.goto('/keys?hl=en');
  await page.getByTestId('cookie-reject-btn').click();

  const intro = page.getByTestId('first-run-intro');
  await expect(intro).toBeVisible();
  await expect(intro).toContainText('30-second tour');
  await expect(page.getByTestId('verify-preview-card')).toBeVisible();
  await expect(page.getByTestId('verify-preview-status')).toContainText('Tamper check passed');
  await expect(page.getByTestId('verify-preview-real-link')).toHaveAttribute(
    'href',
    '/verify?demo=sample',
  );

  // The mock is interactive: replaying shows the checking state, then returns
  // to the verified verdict without touching any real data.
  await page.getByTestId('verify-preview-replay-btn').click();
  await expect(page.getByTestId('verify-preview-status')).toContainText('Checking pixels');
  await expect(page.getByTestId('verify-preview-status')).toContainText('Tamper check passed');

  await page.getByTestId('simple-keys-label-input').fill('Preview Studio');
  await page.getByTestId('simple-keys-passphrase-input').fill('preview-test-passphrase');
  await page.getByTestId('simple-keys-create-btn').click();

  // Once a key exists the intro collapses automatically and the backup step
  // is shown immediately.
  await expect(page.getByTestId('simple-keys-download-backup-btn')).toBeVisible();
  await expect(page.getByTestId('first-run-intro')).toHaveCount(0);
});

test('blocks Start until .chkey.json is saved or verified in Simple Mode', async ({ page }) => {
  await page.goto('/keys?hl=en');
  await page.getByTestId('cookie-reject-btn').click();
  await page.getByTestId('simple-keys-label-input').fill('Gate Studio');
  await page.getByTestId('simple-keys-passphrase-input').fill('gate-test-backup-passphrase');
  await page.getByTestId('simple-keys-create-btn').click();

  // Step 2 is reached, but Start does not exist until the artist exports or re-opens the backup.
  await expect(page.getByTestId('simple-keys-download-backup-btn')).toBeVisible();
  await expect(page.getByTestId('simple-keys-continue-btn')).toBeDisabled();
  await expect(page.getByTestId('simple-keys-start-btn')).toHaveCount(0);

  const [backup] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('simple-keys-download-backup-btn').click(),
  ]);
  expect(backup.suggestedFilename()).toMatch(/\.chkey\.json$/);

  // A download alone no longer unlocks Start: the artist must confirm the
  // file was kept somewhere outside this browser/device.
  await expect(page.getByTestId('simple-keys-saved-confirm')).toBeVisible();
  await expect(page.getByTestId('simple-keys-continue-btn')).toBeDisabled();
  await page.getByTestId('simple-keys-saved-confirm').check();
  await expect(page.getByTestId('simple-keys-continue-btn')).toBeEnabled();
  await page.getByTestId('simple-keys-continue-btn').click();
  await expect(page.getByTestId('simple-keys-start-btn')).toBeVisible();
  await expect(page.getByTestId('simple-keys-start-btn')).toContainText(/Certify|作品/);
});
