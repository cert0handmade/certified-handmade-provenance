import { mockProofRelays } from '../helpers/mockProofRelays';
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { buildWorkingProjectPsd } from '../helpers/artworkFixtures';
import { createVerifiedKey } from '../helpers/keyOnboarding';
import { decodePngToCanonicalRgba8 } from '../../src/core/image/pngCodec';

test.beforeEach(async ({ context }) => { await mockProofRelays(context); });

test.describe('GalleryDeck (/gallerydeck)', () => {
  for (const variant of [
    { borderless: false, style: 'frosted-light' },
    { borderless: true, style: 'modules-dark' },
    { borderless: true, style: 'modules-light' },
  ] as const) {
  const { borderless, style } = variant;
  test(`in-image signing publishes encrypted proof (${borderless ? style : 'camera priority'})`, async ({ page }, testInfo) => {
    const proofStore = await mockProofRelays(page.context());
    await page.goto('/?hl=en');
    await page.getByTestId('cookie-reject-btn').click();
    await createVerifiedKey(page, testInfo, 'Private Studio');
    await page.getByTestId('simple-keys-start-btn').click();
    const projectPath = testInfo.outputPath('local-study.psd');
    writeFileSync(projectPath, style === 'modules-light' ? buildWorkingProjectPsd(3, 800, 600, [30, 20, 60]) : buildWorkingProjectPsd());
    await page.getByTestId('gallerydeck-file-input').setInputFiles(projectPath);
    await page.getByTestId('certify-modal-author-input').fill('Private Studio');
    await page.getByTestId('certify-modal-title-input').fill('Local Study');
    await page.getByTestId('gallerydeck-borderless-qr').setChecked(borderless);
    await page.getByTestId('certify-modal-next-placement-btn').click();
    await page.getByTestId('qr-placement-style-select').selectOption(style);
    await page.getByRole('button', { name: `Min (${borderless ? 82 : 164}px)` }).click();
    const [signed] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('qr-placement-confirm-btn').click(),
    ]);
    expect(signed.suggestedFilename()).toMatch(/\.png$/);
    expect(proofStore.size).toBeGreaterThanOrEqual(2);
    const path = testInfo.outputPath('minimum-qr.png');
    await signed.saveAs(path);
    const raster = decodePngToCanonicalRgba8(new Uint8Array(readFileSync(path)));
    let whitePixels = 0;
    for (let i = 0; i < raster.data.length; i += 4) {
      if (raster.data[i] === 255 && raster.data[i + 1] === 255 && raster.data[i + 2] === 255) whitePixels += 1;
    }
    // A plate paints a large white block; borderless dark modules paint none.
    if (style === 'frosted-light') expect(whitePixels).toBeGreaterThan(10000);
    else if (style === 'modules-dark') expect(whitePixels).toBeLessThan(2000);
    else expect(whitePixels).toBeGreaterThan(1500); // white modules are drawn
    await page.goto('/verify?hl=en');
    await page.getByTestId('verify-image-input').setInputFiles(path);
    await expect(page.getByTestId('verify-simple-verdict')).toHaveAttribute('data-verdict', 'pass');
  });

  }


  test('warns when a white borderless QR stays unreadable but keeps its colour', async ({ page }, testInfo) => {
    await page.goto('/?hl=en');
    await page.getByTestId('cookie-reject-btn').click();
    await createVerifiedKey(page, testInfo, 'Grey Studio');
    await page.getByTestId('simple-keys-start-btn').click();
    const projectPath = testInfo.outputPath('grey-study.psd');
    writeFileSync(projectPath, buildWorkingProjectPsd(3, 800, 600, [154, 154, 154]));
    await page.getByTestId('gallerydeck-file-input').setInputFiles(projectPath);
    await page.getByTestId('certify-modal-author-input').fill('Grey Studio');
    await page.getByTestId('certify-modal-title-input').fill('Grey Study');
    await page.getByTestId('gallerydeck-borderless-qr').setChecked(true);
    await page.getByTestId('certify-modal-next-placement-btn').click();
    await page.getByTestId('qr-placement-style-select').selectOption('modules-light');
    await page.getByRole('button', { name: 'Min (82px)' }).click();
    const [signed] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('qr-placement-confirm-btn').click(),
    ]);
    await expect(page.getByTestId('gallerydeck-toast')).toContainText(/hard to scan/i);
    const path = testInfo.outputPath('grey-white-qr.png');
    await signed.saveAs(path);
    const raster = decodePngToCanonicalRgba8(new Uint8Array(readFileSync(path)));
    let white = 0;
    for (let i = 0; i < raster.data.length; i += 4) if (raster.data[i] > 250) white += 1;
    expect(white).toBeGreaterThan(1500);
  });

  test('imported artwork cannot be signed before key backup confirmation', async ({ page }, testInfo) => {
    await page.goto('/gallerydeck?hl=en');
    await page.getByTestId('cookie-reject-btn').click();
    const projectPath = testInfo.outputPath('ink-study.psd');
    writeFileSync(projectPath, buildWorkingProjectPsd());
    await page.getByTestId('gallerydeck-file-input').setInputFiles(projectPath);
    await page.getByTestId('certify-modal-author-input').fill('Studio Example');
    await page.getByTestId('certify-modal-title-input').fill('Ink Study');
    await page.getByTestId('certify-modal-qrmode-outer-border').click();
    await page.getByTestId('certify-modal-confirm-outer-btn').click();
    await expect(page.getByTestId('gallerydeck-backup-gate-cta')).toHaveAttribute('href', '/keys');
  });

  test('renders empty state, imports artwork, navigates with keyboard, certifies, and exports/restores .chdeck', async ({
    page,
  }, testInfo) => {
    await page.goto('/keys?hl=en');
    await page.getByTestId('cookie-reject-btn').click();
    await page.getByTestId('header-mode-toggle-advanced').click();
    await page.getByTestId('keygen-label').fill('GalleryDeck Test Key');
    await page.getByTestId('keygen-passphrase').fill('gallery-test-passphrase');
    await page.getByTestId('keygen-passphrase-confirm').fill('gallery-test-passphrase');
    await page.getByTestId('keygen-submit').click();
    await expect(page.getByTestId('keys-unbacked-alert')).toBeVisible();
    const backupPromise = page.waitForEvent('download');
    await page.getByTestId('download-pending-backup').click();
    const backup = await backupPromise;
    expect(backup.suggestedFilename()).toMatch(/\.chkey\.json$/);
    const backupPath = testInfo.outputPath('gallery.chkey.json');
    await backup.saveAs(backupPath);
    await page.getByTestId('header-mode-toggle-simple').click();
    await page.locator('#simple-verify-pass').fill('gallery-test-passphrase');
    await page.getByTestId('simple-keys-verify-file-input').setInputFiles(backupPath);
    await page.getByTestId('simple-keys-verify-btn').click();
    await expect(page.getByTestId('simple-keys-start-btn')).toBeVisible();

    await page.goto('/gallerydeck?hl=en');

    await expect(page.getByTestId('gallerydeck-page')).toBeVisible();
    await expect(page.getByTestId('gallerydeck-empty-state')).toBeVisible();

    // Import native artwork, then dismiss the automatic certification prompt to browse.
    const projects = ['alpha-sketch.psd', 'beta-illustration.psd'].map((name) => {
      const projectPath = testInfo.outputPath(name);
      writeFileSync(projectPath, buildWorkingProjectPsd());
      return projectPath;
    });
    const input = page.getByTestId('gallerydeck-file-input');
    if (await input.getAttribute('multiple') === null) {
      for (const project of projects.toReversed()) {
        await input.setInputFiles(project);
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      }
    } else {
      await input.setInputFiles(projects);
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    }

    await expect(page.getByTestId('gallerydeck-carousel')).toBeVisible();
    await expect(page.getByTestId('gallerydeck-card-0')).toHaveAttribute('data-focused', 'true');
    await expect(page.getByTestId('gallerydeck-spotlight-stage')).not.toContainText('alpha-sketch');
    await expect(page.getByTestId('gallerydeck-carousel')).not.toContainText('alpha-sketch');
    await expect(page.getByTestId('gallerydeck-carousel')).not.toContainText('beta-illustration');

    // Keyboard navigation: ArrowRight -> focuses card 1, Enter -> opens detail drawer
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('gallerydeck-card-1')).toHaveAttribute('data-focused', 'true');

    await page.keyboard.press('Enter');
    await expect(page.getByTestId('gallerydeck-detail-drawer')).toBeVisible();
    await expect(page.getByTestId('detail-status-unverified')).toBeVisible();

    // Certify Now via existing Ed25519 + QR pipeline
    await page.getByTestId('gallerydeck-certify-btn').click();
    await page.getByTestId('certify-modal-author-input').fill('Studio Example');
    await page.getByTestId('certify-modal-title-input').fill('Beta Illustration');
    await page.getByTestId('certify-modal-qrmode-outer-border').click();
    await page.getByTestId('certify-modal-confirm-outer-btn').click();
    await expect(page.getByTestId('detail-status-signed')).toBeVisible({ timeout: 15_000 });

    // Verify signed artwork
    await page.getByTestId('gallerydeck-verify-btn').click();
    await expect(page.getByTestId('gallerydeck-toast')).toBeVisible();

    // Close detail drawer with Escape
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('gallerydeck-detail-drawer')).toBeHidden();

    // Portable archives are exposed in Advanced mode.
    await page.getByTestId('header-mode-toggle-advanced').click();
    await page.getByTestId('gallerydeck-open-sync-btn').click();
    await expect(page.getByTestId('gallerydeck-sync-modal')).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('gallerydeck-export-archive-btn').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.chdeck$/);
    const archivePath = testInfo.outputPath('gallery.chdeck');
    await download.saveAs(archivePath);
    await page.getByTestId('gallerydeck-archive-file-input').setInputFiles(archivePath);
    await expect(page.getByTestId('gallerydeck-toast')).toContainText(/restored/i);
  });
});
