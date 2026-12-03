import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { buildIllustrationPng, buildWorkingProjectPsd } from '../helpers/artworkFixtures';
import { createVerifiedKey } from '../helpers/keyOnboarding';
import { mockProofRelays } from '../helpers/mockProofRelays';
import { decodeQrFromCanonicalRaster } from '../../src/core/qr/qrDecoder';
import { decodePngToCanonicalRgba8 } from '../../src/core/image/pngCodec';

test('saves a local proof during a relay outage and publishes the short QR on retry', async ({
  page,
  context,
}, testInfo) => {
  let readable = false;
  const events = await mockProofRelays(context, { readable: () => readable });
  await page.goto('/?hl=en');
  await page.getByTestId('cookie-reject-btn').click();
  await createVerifiedKey(page, testInfo, 'Local Studio');
  await page.goto('/create?hl=en');
  const art = testInfo.outputPath('illustration.png');
  const project = testInfo.outputPath('illustration.psd');
  writeFileSync(art, buildIllustrationPng());
  writeFileSync(project, buildWorkingProjectPsd());
  await page.getByTestId('create-image-input').setInputFiles(art);
  await page.getByTestId('create-source-project-input').setInputFiles(project);
  await expect(page.getByTestId('source-project-verified-badge')).toBeVisible();
  await page.getByTestId('create-title-input').fill('Relay Test Study');

  // Relay outage: the signed artwork and portable proof are still saved locally.
  const localDownloadPromise = page.waitForEvent('download');
  await page.getByTestId('create-sign-button').click();
  await expect(page.getByTestId('create-result-section')).toBeVisible({ timeout: 30_000 });
  const offlinePng = testInfo.outputPath('offline-signed.png');
  const localDownload = await localDownloadPromise;
  await localDownload.saveAs(offlinePng);
  await expect(page.getByTestId('create-online-proof-pending')).toBeVisible();
  await expect(page.getByTestId('create-sns-retry-btn')).toBeVisible();
  await expect(page.getByTestId('create-title-input')).toHaveValue('Relay Test Study');

  // Connectivity returns: one click publishes the encrypted proof and yields
  // the short /p/#... link + QR without re-signing or losing the draft.
  readable = true;
  await page.getByTestId('create-sns-retry-btn').click();
  await expect(page.getByTestId('create-sns-qr')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('create-online-proof-pending')).toHaveCount(0);
  await expect(page.getByTestId('create-sns-share-card')).toContainText(
    'Verification link ready',
  );

  const shareText = await page.getByTestId('create-sns-share-card').innerText();
  const shortLink = shareText.match(
    /https:\/\/www\.certified-handmade\.com\/p\/#2[0-9]{39}/,
  )?.[0];
  expect(shortLink).toBeTruthy();
  expect(events.size).toBeGreaterThanOrEqual(2);

  const link = new URL(shortLink!);
  await page.goto(`${link.pathname}${link.hash}`);
  await expect(page.getByTestId('status-signature')).toContainText('Valid');

  // The offline fallback PNG remains independently verifiable too.
  const qr = decodeQrFromCanonicalRaster(decodePngToCanonicalRgba8(readFileSync(offlinePng)));
  expect(qr?.rawText).toMatch(/^HTTPS:\/\/CERTIFIED-HANDMADE\.COM\/#/);
});
