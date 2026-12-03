import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { buildIllustrationPng, buildWorkingProjectPsd } from '../helpers/artworkFixtures';
import { createVerifiedKey } from '../helpers/keyOnboarding';
import { mockProofRelays } from '../helpers/mockProofRelays';

async function enableAdvancedMode(page: Page): Promise<void> {
  await page.getByTestId('header-mode-toggle-advanced').click();
  await expect(page.getByTestId('advanced-cockpit-bar')).toBeVisible();
}

async function enableSimpleMode(page: Page): Promise<void> {
  await page.getByTestId('header-mode-toggle-simple').click();
  await expect(page.getByTestId('advanced-cockpit-bar')).toHaveCount(0);
}

async function uploadArtworkWithProject(
  page: Page,
  artPath: string,
  testInfo: TestInfo,
): Promise<void> {
  await page.getByTestId('create-image-input').setInputFiles(artPath);
  const projectPath = testInfo.outputPath(`${path.basename(artPath)}.psd`);
  fs.writeFileSync(projectPath, buildWorkingProjectPsd());
  await page.getByTestId('create-source-project-input').setInputFiles(projectPath);
  await expect(page.getByTestId('source-project-verified-badge')).toBeVisible();
}

async function prepareKey(page: Page, testInfo: TestInfo): Promise<void> {
  await page.goto('/');
  await page.getByTestId('cookie-reject-btn').click();
  await createVerifiedKey(page, testInfo, 'Guardrail Studio');
  await page.getByTestId('simple-keys-start-btn').click();
}

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    try {
      window.localStorage.setItem('chm_interactive_tutorial_seen_v1', 'skipped');
    } catch {
      // ignore
    }
  });
  await mockProofRelays(context);
});

test.describe('Zero-loss key onboarding and illustrator-first guardrails', () => {
  test('blocks Start until the recovery file is saved, then preserves the draft across mode switches', async ({
    page,
  }, testInfo) => {
    await prepareKey(page, testInfo);
    await page.goto('/create');

    const artPath = testInfo.outputPath('draft-preserved.png');
    fs.writeFileSync(artPath, buildIllustrationPng(420, 320));
    await uploadArtworkWithProject(page, artPath, testInfo);
    await page.getByTestId('create-author-input').fill('Haruka Draft');
    await page.getByTestId('create-title-input').fill('Mode Switch Study');

    // Simple -> Advanced -> Simple keeps every field, the decoded artwork, and
    // the verified source-project metadata without re-uploading.
    await enableAdvancedMode(page);
    await expect(page.getByTestId('create-author-input')).toHaveValue('Haruka Draft');
    await expect(page.getByTestId('create-title-input')).toHaveValue('Mode Switch Study');
    await expect(page.getByTestId('source-project-verified-badge')).toBeVisible();

    await enableSimpleMode(page);
    await expect(page.getByTestId('create-author-input')).toHaveValue('Haruka Draft');
    await expect(page.getByTestId('create-title-input')).toHaveValue('Mode Switch Study');
    await expect(page.getByTestId('source-project-verified-badge')).toBeVisible();
    await expect(page.getByTestId('create-outer-live-preview')).toBeVisible();

    // Simple Mode keeps protocol/relay wording inside the disclosure only.
    const mainText = await page.locator('main').innerText();
    expect(mainText).not.toContain('Nostr relay');
    expect(mainText).not.toContain('Ed25519');
  });

  test('shows an unbacked-key warning on /create and remembers dismissal for the session', async ({
    page,
  }) => {
    await page.goto('/keys?hl=en');
    await page.getByTestId('cookie-reject-btn').click();
    await page.getByTestId('simple-keys-label-input').fill('Unbacked Studio');
    await page.getByTestId('simple-keys-passphrase-input').fill('unbacked-test-passphrase');
    await page.getByTestId('simple-keys-create-btn').click();
    await expect(page.getByTestId('simple-keys-download-backup-btn')).toBeVisible();

    await page.goto('/create');
    const warning = page.getByTestId('create-key-backup-warning');
    await expect(warning).toBeVisible();
    await page.getByTestId('create-dismiss-backup-notice').click();
    await expect(warning).toHaveCount(0);

    await page.reload();
    await expect(page.getByTestId('create-key-backup-warning')).toHaveCount(0);
  });

  test('replaces a stripped social-media image error with the local recovery card', async ({
    page,
  }, testInfo) => {
    await prepareKey(page, testInfo);
    await page.goto('/verify');
    await enableSimpleMode(page);

    const plainPath = testInfo.outputPath('stripped-by-sns.png');
    fs.writeFileSync(plainPath, buildIllustrationPng(160, 120));
    await page.getByTestId('verify-image-input').setInputFiles(plainPath);

    await expect(page.getByTestId('verify-sns-recovery-card')).toBeVisible();
    await expect(page.getByTestId('verify-error-alert')).toHaveCount(0);
    await expect(page.getByTestId('verify-recovery-original-btn')).toBeVisible();
    await expect(page.getByTestId('verify-recovery-scan-btn')).toBeVisible();

    // Paste-link action switches to the proof tab and focuses the link field.
    await page.getByTestId('verify-recovery-paste-link-btn').click();
    await expect(page.getByTestId('verify-proof-textarea')).toBeVisible();
    await expect(page.getByTestId('verify-proof-textarea')).toBeFocused();
  });

  test('saves a signed artwork locally when offline and offers retry once connectivity returns', async ({
    page,
    context,
  }, testInfo) => {
    await prepareKey(page, testInfo);
    await page.goto('/create');

    const artPath = testInfo.outputPath('offline-sign.png');
    fs.writeFileSync(artPath, buildIllustrationPng(320, 240));
    await uploadArtworkWithProject(page, artPath, testInfo);
    await page.getByTestId('create-author-input').fill('Offline Artist');
    await page.getByTestId('create-title-input').fill('Storm Sketch');

    await context.setOffline(true);
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('create-sign-button').click();
    await expect(page.getByTestId('create-result-section')).toBeVisible({ timeout: 30_000 });
    const download = await downloadPromise;
    await download.saveAs(testInfo.outputPath('offline-signed.png'));

    await expect(page.getByTestId('create-online-proof-pending')).toBeVisible();
    await expect(page.getByTestId('create-sns-retry-btn')).toBeVisible();
    await expect(page.getByTestId('create-signed-on-device')).toBeVisible();
    await expect(page.getByTestId('create-sns-qr')).toHaveCount(0);

    const a11y = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    const blocking = a11y.violations.filter(
      (violation) => violation.impact === 'critical' || violation.impact === 'serious',
    );
    expect(blocking, JSON.stringify(blocking.map((v) => v.id))).toEqual([]);

    // Technical internals stay inside the disclosure.
    await page.locator('[data-testid="create-simple-technical"] > button').click();
    await expect(page.getByTestId('create-simple-technical-protocol')).toContainText('v');
    await expect(page.getByTestId('create-simple-technical-hash')).toBeVisible();

    await context.setOffline(false);
    await page.getByTestId('create-sns-retry-btn').click();
    await expect(page.getByTestId('create-sns-qr')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('create-online-proof-pending')).toHaveCount(0);
  });
});
