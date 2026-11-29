import { expect, type Page, type TestInfo } from '@playwright/test';

/** Create a fresh key and verify the actual downloaded backup via the Simple UI. */
export async function createVerifiedKey(page: Page, testInfo: TestInfo, label: string) {
  const passphrase = 'local-test-backup-passphrase';
  await page.getByTestId('simple-keys-label-input').fill(label);
  await page.getByTestId('simple-keys-passphrase-input').fill(passphrase);
  await page.getByTestId('simple-keys-create-btn').click();
  const [backup] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('simple-keys-download-backup-btn').click(),
  ]);
  expect(backup.suggestedFilename()).toMatch(/\.chkey\.json$/);
  const backupPath = testInfo.outputPath(`${label}.chkey.json`);
  await backup.saveAs(backupPath);
  await page.locator('#simple-verify-pass').fill(passphrase);
  await page.getByTestId('simple-keys-verify-file-input').setInputFiles(backupPath);
  await page.getByTestId('simple-keys-verify-btn').click();
  await expect(page.getByTestId('simple-keys-start-btn')).toBeVisible();
}
