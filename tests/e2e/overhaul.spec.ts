import { mockProofRelays } from '../helpers/mockProofRelays';
import fs from 'node:fs';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { buildIllustrationPng, buildWorkingProjectPsd } from '../helpers/artworkFixtures';
import { createVerifiedKey } from '../helpers/keyOnboarding';
import { decode as decodePng, encode as encodePng } from 'fast-png';

function buildTestPng(width = 180, height = 140): Buffer {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = (x * 9 + y * 3) & 0xff;
      data[i + 1] = (x * 4 + y * 11) & 0xff;
      data[i + 2] = (x * 13 + y * 5) & 0xff;
      data[i + 3] = 255;
    }
  }
  return Buffer.from(encodePng({ width, height, data, depth: 8, channels: 4 }));
}

async function completeFirstRun(page: Page, testInfo: TestInfo) {
  await page.goto('/');
  await page.getByTestId('cookie-reject-btn').click();
  await createVerifiedKey(page, testInfo, 'Studio Example');
  await page.getByTestId('simple-keys-start-btn').click();
  await expect(page.getByTestId('gallerydeck-empty-state')).toBeVisible();
}

async function uploadProject(page: Page, testInfo: TestInfo) {
  const path = testInfo.outputPath('working-project.psd');
  fs.writeFileSync(path, buildWorkingProjectPsd());
  await page.getByTestId('create-source-project-input').setInputFiles(path);
  await expect(page.getByTestId('source-project-verified-badge')).toBeVisible();
}

test.beforeEach(async ({ context }) => { await mockProofRelays(context); });

test.describe('Dual-Mode UX Overhaul, Progressive HelpTips & Tactile Flows', () => {
  test('first-time Simple Mode signing after verified backup, StampCeremony, and QR style switch', async ({
    page,
  }, testInfo) => {
    await completeFirstRun(page, testInfo);
    await page.goto('/create');

    const artPath = testInfo.outputPath('kid-drawing.png');
    fs.writeFileSync(artPath, buildIllustrationPng(400, 300));
    await page.getByTestId('create-image-input').setInputFiles(artPath);
    await uploadProject(page, testInfo);

    await page.getByTestId('create-author-input').fill('Sakura Kid');
    await page.getByTestId('create-title-input').fill('Sunny Sky');

    // Toggle Simple QR style tip + switch between Outer Frame and In-Image Stamp
    await page.getByTestId('create-qr-style-tip-btn').click();
    await expect(page.getByTestId('create-qr-style-tip-panel')).toHaveAttribute('data-open', 'true');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('create-qr-style-tip-panel')).toHaveAttribute('data-open', 'false');

    await page.getByTestId('create-simple-style-inside').click();
    await expect(page.getByTestId('create-inside-live-preview')).toBeVisible();
    await page.getByTestId('create-simple-style-outer').click();
    await expect(page.getByTestId('create-outer-live-preview')).toBeVisible();

    // Sign seamlessly -> triggers auto keygen + StampCeremony + automatic PNG download
    const signedDlPromise = page.waitForEvent('download');
    await page.getByTestId('create-sign-button').click();
    await expect(page.getByTestId('create-result-section')).toBeVisible();
    await expect(page.getByTestId('stamp-ceremony-overlay')).toBeVisible();
    const signedDl = await signedDlPromise;
    expect(signedDl.suggestedFilename()).toContain('.certified-handmade.png');

    // Keep coverage for contextual backup help while verifying signing reused the key.
    await expect(page.getByTestId('create-post-backup-card')).toBeVisible();
    await page.getByTestId('create-backup-tip-btn').click();
    await expect(page.getByTestId('create-backup-tip-panel')).toHaveAttribute('data-open', 'true');

    // Reload and confirm Artist Name convenience memory works in localStorage
    await page.reload();
    await expect(page.getByTestId('create-author-input')).toHaveValue('Sakura Kid');

    // Check Advanced Cockpit Ribbon shows live auto-created key metadata
    await page.getByTestId('header-mode-toggle-advanced').click();
    await expect(page.getByTestId('advanced-status-ribbon')).toBeVisible();
    await expect(page.getByTestId('ribbon-key-count')).toContainText('1');
  });

  test('1-click Sample verification from GalleryDeck, Pass verdict, and HelpTip mobile safety', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/gallerydeck?hl=en');
    await page.getByTestId('cookie-reject-btn').click();
    await expect(page.getByTestId('gallerydeck-empty-state')).toBeVisible();

    // The sample now lives in the empty deck; keep the narrow-layout assertion.
    const overflowOnHome = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflowOnHome).toBeLessThanOrEqual(1);

    // Launch 1-click Sample Demo -> sweeps ScannerBeam -> displays Pass Verdict + metadata pills
    await page.getByTestId('home-sample-demo-link').click();
    await expect(page).toHaveURL(/\/verify\?demo=sample/);
    await expect(page.getByTestId('verify-simple-verdict')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('verify-simple-verdict')).toHaveAttribute('data-verdict', 'pass');
    await expect(page.getByTestId('verify-simple-meta-pills')).toContainText('Demo Illustrator');
    await expect(page.getByTestId('verify-simple-meta-pills')).toContainText('CC-BY-NC-4.0');

    await page.getByTestId('verify-verdict-tip-btn').click();
    await expect(page.getByTestId('verify-verdict-tip-panel')).toHaveAttribute('data-open', 'true');
    const overflowOnVerify = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflowOnVerify).toBeLessThanOrEqual(1);
    await page.getByTestId('verify-simple-meta-pills').click();
    await expect(page.getByTestId('verify-verdict-tip-panel')).toHaveAttribute('data-open', 'false');
  });

  test('Dual-Mode pill persists across reloads & Japanese browser locale auto-detects cleanly without bilingual DOM blocks', async ({
    browser,
  }, testInfo) => {
    const jaContext = await browser.newContext({ locale: 'ja-JP' });
    await mockProofRelays(jaContext);
    const page = await jaContext.newPage();

    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
    await expect(page.getByTestId('home-first-key-onboarding')).toContainText('あなた専用の鍵をつくります');
    await expect(page.getByTestId('header-mode-toggle-simple')).toHaveAttribute('aria-pressed', 'true');

    // Ensure no mixed English/Japanese jargon leaks in Simple Mode home
    const mainText = await page.locator('main').innerText();
    expect(mainText).not.toContain('Ed25519');
    expect(mainText).not.toContain('Your art. Your proof.');

    // Toggle to Advanced Mode -> reload -> remains in Advanced Mode
    await page.getByTestId('header-mode-toggle-advanced').click();
    await expect(page.getByTestId('advanced-cockpit-bar')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('header-mode-toggle-advanced')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('advanced-cockpit-bar')).toBeVisible();
    await expect(page.getByTestId('home-advanced-page')).toBeVisible();

    // Verify Advanced /spec route works cleanly
    await page.getByTestId('cockpit-spec-link').click();
    await expect(page).toHaveURL(/\/spec$/);
    await expect(page.getByTestId('docs-selfhost-section')).toBeVisible();

    // Check uncertified warn verdict in Simple Mode
    await page.getByTestId('header-mode-toggle-simple').click();
    await page.goto('/verify');
    const plainPath = testInfo.outputPath('plain-drawing.png');
    const rawPng = buildTestPng(120, 90);
    const decoded = decodePng(rawPng);
    fs.writeFileSync(plainPath, Buffer.from(encodePng(decoded)));

    await page.getByTestId('verify-image-input').setInputFiles(plainPath);
    await expect(page.getByTestId('verify-simple-verdict')).toBeVisible();
    await expect(page.getByTestId('verify-simple-verdict')).toHaveAttribute('data-verdict', 'no-seal');

    await jaContext.close();
  });

  test('iPad Japanese viewport: tapping 作品の内側 stays in-page preserving inputs and renders non-blob previews cleanly', async ({
    browser,
  }, testInfo) => {
    const ipadContext = await browser.newContext({
      locale: 'ja-JP',
      viewport: { width: 820, height: 1180 },
      hasTouch: true,
    });
    await mockProofRelays(ipadContext);
    const page = await ipadContext.newPage();

    await completeFirstRun(page, testInfo);
    await page.goto('/create');

    const artPath = testInfo.outputPath('ipad-drawing.png');
    fs.writeFileSync(artPath, buildIllustrationPng(480, 360));
    await page.getByTestId('create-image-input').setInputFiles(artPath);
    await uploadProject(page, testInfo);
    await page.getByTestId('create-author-input').fill('ハルカ');
    await page.getByTestId('create-title-input').fill('青空スケッチ');

    // Simple Mode: toggle to 絵の中にQR -> stays strictly on /create & keeps all inputs + image preview intact
    await page.getByTestId('create-simple-style-inside').click();
    await expect(page).toHaveURL(/\/create$/);
    await expect(page.getByTestId('create-author-input')).toHaveValue('ハルカ');
    await expect(page.getByTestId('create-title-input')).toHaveValue('青空スケッチ');
    await expect(page.getByTestId('create-inside-live-preview')).toBeVisible();

    // Switch to Advanced Mode and tap 作品の内側 -> must stay on /create and keep all inputs & canvas studio
    await page.getByTestId('header-mode-toggle-advanced').click();
    await expect(page.getByTestId('create-mode-studio')).toContainText('作品の内側');
    await page.getByTestId('create-mode-studio').click();
    await expect(page).toHaveURL(/\/create$/);
    await expect(page.getByTestId('create-mode-studio')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('create-author-input')).toHaveValue('ハルカ');
    await expect(page.getByTestId('create-title-input')).toHaveValue('青空スケッチ');
    await expect(page.getByTestId('qrstudio-preview-canvas')).toBeVisible();

    // Ensure zero broken <img> or blob: URLs exist on /create
    const createImgs = await page.evaluate(() =>
      Array.from(document.querySelectorAll('img')).map((img) => ({
        src: img.getAttribute('src') || '',
        complete: img.complete,
        naturalWidth: img.naturalWidth,
      })),
    );
    expect(createImgs.length).toBeGreaterThan(0);
    for (const img of createImgs) {
      expect(img.src.startsWith('blob:')).toBe(false);
      expect(img.complete).toBe(true);
      expect(img.naturalWidth).toBeGreaterThan(0);
    }

    // Sign a high-contrast, appropriately sized in-image QR for the preview round trip.
    await page.getByTestId('create-qr-advanced').locator('button[aria-expanded]').click();
    // Appearance follows the artwork; only size and borderless are user choices.
    await expect(page.getByTestId('qrstudio-style-select')).toHaveCount(0);
    await expect(page.getByTestId('qrstudio-quietzone-select')).toBeVisible();
    await expect(page.getByTestId('qrstudio-quietzone-select')).toHaveValue('4');
    await expect(page.getByTestId('qrstudio-quietzone-select')).toBeDisabled();
    await page.getByTestId('qrstudio-optimize-size-btn').click();
    const dlPromise = page.waitForEvent('download');
    await page.getByTestId('create-sign-button').click();
    const dl = await dlPromise;
    await expect(page.getByTestId('create-signed-preview')).toBeVisible();
    await expect(page.getByTestId('create-qr-readability-warn')).toHaveCount(0);
    const signedImgOk = await page.getByTestId('create-signed-preview').evaluate((el) => {
      if (el instanceof HTMLImageElement) {
        return !el.src.startsWith('blob:') && el.complete && el.naturalWidth > 0;
      }
      return el instanceof HTMLCanvasElement && el.width > 0 && el.height > 0;
    });
    expect(signedImgOk).toBe(true);

    const signedPath = testInfo.outputPath('ipad-signed.png');
    await dl.saveAs(signedPath);
    await page.goto('/verify');
    await page.getByTestId('verify-image-input').setInputFiles(signedPath);
    await expect(page.getByTestId('verify-attached-preview')).toBeVisible();
    const verifyImgOk = await page.getByTestId('verify-attached-preview').evaluate((el) => {
      if (el instanceof HTMLImageElement) {
        return !el.src.startsWith('blob:') && el.complete && el.naturalWidth > 0;
      }
      return el instanceof HTMLCanvasElement && el.width > 0 && el.height > 0;
    });
    expect(verifyImgOk).toBe(true);
    await expect(page.getByTestId('status-signature')).toBeVisible();

    await ipadContext.close();
  });

  test('large (>1200px) canvas clicking 作品の内側 / 絵の中にQR never throws qrMask bounds error and signs cleanly', async ({
    browser,
  }, testInfo) => {
    const jaContext = await browser.newContext({
      locale: 'ja-JP',
      viewport: { width: 820, height: 1180 },
      hasTouch: true,
    });
    await mockProofRelays(jaContext);
    const page = await jaContext.newPage();

    await completeFirstRun(page, testInfo);
    await page.goto('/create');

    const largeArtPath = testInfo.outputPath('large-canvas-1600x1400.png');
    fs.writeFileSync(largeArtPath, buildIllustrationPng(1600, 1400));
    await page.getByTestId('create-image-input').setInputFiles(largeArtPath);
    await uploadProject(page, testInfo);
    await page.getByTestId('create-author-input').fill('ミキ');
    await page.getByTestId('create-title-input').fill('大型キャンバス作品');

    // Simple Mode -> click 絵の中にQR (previously crashed RouteErrorBoundary on >1200px canvases)
    await page.getByTestId('create-simple-style-inside').click();
    await expect(page).toHaveURL(/\/create$/);
    await expect(page.getByTestId('create-inside-live-preview')).toBeVisible();
    await expect(page.locator('body')).not.toContainText('qrMask must fit inside artwork region bounds');

    // Advanced Mode -> click 作品の内側 -> must render In-Image QR Studio cleanly without throwing
    await page.getByTestId('header-mode-toggle-advanced').click();
    await page.getByTestId('create-mode-studio').click();
    await expect(page.getByTestId('create-mode-studio')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('qrstudio-preview-canvas')).toBeVisible();
    await expect(page.locator('body')).not.toContainText('qrMask must fit inside artwork region bounds');

    // Sign large canvas with bottom-right (>1200px) qrMask and confirm valid download
    const dlPromise = page.waitForEvent('download');
    await page.getByTestId('create-sign-button').click();
    const dl = await dlPromise;
    expect(dl.suggestedFilename()).toContain('.in-image-qr.certified-handmade.png');
    await expect(page.getByTestId('create-result-section')).toBeVisible();

    await jaContext.close();
  });

  test('responsive footer grid and zero document horizontal overflow across routes on mobile (360px) and desktop', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      locale: 'ja-JP',
      viewport: { width: 360, height: 800 },
    });
    const page = await context.newPage();

    await page.goto('/');
    await page.getByTestId('cookie-reject-btn').click();

    const routes = ['/', '/create', '/verify', '/keys', '/exchange', '/storage', '/vault', '/devices', '/privacypolicy'];

    for (const mode of ['simple', 'advanced'] as const) {
      await page.getByTestId(`header-mode-toggle-${mode}`).click();
      for (const route of routes) {
        await page.goto(route);
        await expect(page.locator('footer')).toBeVisible();
        await expect(page.getByTestId('footer-grid')).toBeVisible();
        await expect(page.getByTestId('footer-social-grid')).toBeVisible();
        await expect(page.getByTestId('footer-legal-row')).toBeVisible();

        const metrics = await page.evaluate(() => {
          const docOverflow =
            document.documentElement.scrollWidth - document.documentElement.clientWidth;
          const viewport = document.documentElement.clientWidth;
          const rect = (testId: string) => {
            const el = document.querySelector(`[data-testid="${testId}"]`);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { left: r.left, right: r.right, width: r.width };
          };
          return {
            docOverflow,
            viewport,
            grid: rect('footer-grid'),
            social: rect('footer-social-grid'),
          };
        });

        expect(metrics.docOverflow, `${mode} ${route} docOverflow`).toBeLessThanOrEqual(1);
        expect(metrics.grid, `${mode} ${route} footer grid`).not.toBeNull();
        expect(metrics.social, `${mode} ${route} social grid`).not.toBeNull();
        expect(metrics.grid!.right, `${mode} ${route} footer grid right`).toBeLessThanOrEqual(
          metrics.viewport + 1,
        );
        expect(metrics.social!.right, `${mode} ${route} social grid right`).toBeLessThanOrEqual(
          metrics.viewport + 1,
        );
        expect(metrics.social!.width, `${mode} ${route} social grid width`).toBeLessThanOrEqual(
          metrics.viewport,
        );
      }
    }

    await context.close();
  });
});
