import { mockProofRelays } from '../helpers/mockProofRelays';
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { buildWorkingProjectPsd } from '../helpers/artworkFixtures';
import { createVerifiedKey } from '../helpers/keyOnboarding';
import { decodePngToCanonicalRgba8 } from '../../src/core/image/pngCodec';

test.beforeEach(async ({ context }) => { await mockProofRelays(context); });

test.describe('GalleryDeck (/gallerydeck)', () => {
  for (const borderless of [false, true]) {
  const style = borderless ? 'auto-borderless' : 'frosted-light';
  test(`in-image signing publishes encrypted proof (${borderless ? style : 'camera priority'})`, async ({ page }, testInfo) => {
    const proofStore = await mockProofRelays(page.context());
    await page.goto('/?hl=en');
    await page.getByTestId('cookie-reject-btn').click();
    await createVerifiedKey(page, testInfo, 'Private Studio');
    await page.getByTestId('simple-keys-start-btn').click();
    const projectPath = testInfo.outputPath('local-study.psd');
    writeFileSync(projectPath, buildWorkingProjectPsd());
    await page.getByTestId('gallerydeck-file-input').setInputFiles(projectPath);
    await page.getByTestId('certify-modal-author-input').fill('Private Studio');
    await page.getByTestId('certify-modal-title-input').fill('Local Study');
    await page.getByTestId('gallerydeck-borderless-qr').setChecked(borderless);
    await page.getByTestId('certify-modal-next-placement-btn').click();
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
      if (raster.data[i] >= 200 && raster.data[i + 1] >= 200 && raster.data[i + 2] >= 200) whitePixels += 1;
    }
    // A plate paints a large white block; borderless dark modules paint none.
    if (borderless) expect(whitePixels).toBeLessThan(2000);
    else expect(whitePixels).toBeGreaterThan(6000);
    await page.goto('/verify?hl=en');
    await page.getByTestId('verify-image-input').setInputFiles(path);
    await expect(page.getByTestId('verify-simple-verdict')).toHaveAttribute('data-verdict', 'pass');
  });

  }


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
    // Storage lives at /vault now; the GalleryDeck button navigates there
    // instead of opening a duplicate modal.
    await page.getByTestId('gallerydeck-open-sync-btn').click();
    await expect(page).toHaveURL(/\/vault/);
    const storage = page.getByTestId('gallery-storage-panel');
    await expect(storage).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await storage.getByTestId('gallerydeck-export-archive-btn').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.chdeck$/);
    const archivePath = testInfo.outputPath('gallery.chdeck');
    await download.saveAs(archivePath);
    await storage.getByTestId('gallerydeck-archive-file-input').setInputFiles(archivePath);
    await expect(page.getByTestId('gallery-storage-status')).toContainText(/restored/i);
  });

  test('re-verifies an artwork restored without its proof by recovering the burned QR', async ({ page }, testInfo) => {
    await page.goto('/keys?hl=en');
    await page.getByTestId('cookie-reject-btn').click();
    await createVerifiedKey(page, testInfo, 'Restore Studio');

    await page.goto('/gallerydeck?hl=en');
    const projectPath = testInfo.outputPath('restored-piece.psd');
    writeFileSync(projectPath, buildWorkingProjectPsd());
    await page.getByTestId('gallerydeck-file-input').setInputFiles(projectPath);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();

    await page.getByTestId('gallerydeck-card-0').click();
    await page.getByTestId('gallerydeck-certify-btn').click();
    await page.getByTestId('certify-modal-author-input').fill('Restore Studio');
    await page.getByTestId('certify-modal-title-input').fill('Restored Piece');
    await page.getByTestId('certify-modal-next-placement-btn').click();
    await page.getByTestId('qr-placement-confirm-btn').click();
    await expect(page.getByTestId('detail-status-signed')).toBeVisible({ timeout: 20_000 });

    type StoredItem = {
      id: string;
      provenanceStatus: string;
      proofToken?: string;
      proofUrl?: string;
      qrMode: string;
      updatedAt: number;
    };
    type StoredCatalog = { updatedAt: number; items: StoredItem[] };
    const readCatalog = () =>
      page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const req = indexedDB.open('certified-handmade-gallerydeck');
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        const catalog = await new Promise<unknown>((resolve) => {
          const req = db.transaction('catalog', 'readonly').objectStore('catalog').get('main');
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        });
        db.close();
        return catalog as StoredCatalog | null;
      });

    const signed = await readCatalog();
    expect(signed?.items[0]?.proofToken ?? signed?.items[0]?.proofUrl).toBeTruthy();

    // Simulate a legacy Google Drive / `.gdvault` restore: the metadata says
    // "signed" but the proof payload was never stored with the artwork.
    await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('certified-handmade-gallerydeck');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const catalog = await new Promise<StoredCatalog>((resolve) => {
        const req = db.transaction('catalog', 'readonly').objectStore('catalog').get('main');
        req.onsuccess = () => resolve(req.result as StoredCatalog);
        req.onerror = () => resolve({ updatedAt: 0, items: [] });
      });
      const now = Date.now();
      for (const item of catalog.items) {
        delete item.proofToken;
        delete item.proofUrl;
        item.qrMode = 'none';
        item.provenanceStatus = 'signed';
        item.updatedAt = now;
      }
      catalog.updatedAt = now;
      await new Promise<void>((resolve) => {
        const tx = db.transaction('catalog', 'readwrite');
        tx.objectStore('catalog').put(catalog, 'main');
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
      db.close();
    });

    await page.reload();
    await page.getByTestId('gallerydeck-card-0').click();
    await expect(page.getByTestId('detail-status-signed')).toBeVisible();
    await page.getByTestId('gallerydeck-verify-btn').click();

    // Verification must not downgrade a genuinely signed artwork to "unverified";
    // the proof is recovered from the QR burned into the image and persisted.
    await expect(page.getByTestId('detail-status-signed')).toBeVisible({ timeout: 20_000 });
    await expect
      .poll(async () => {
        const catalog = await readCatalog();
        return catalog?.items[0]?.proofToken ?? catalog?.items[0]?.proofUrl ?? null;
      }, { timeout: 10_000 })
      .toBeTruthy();
  });
});
