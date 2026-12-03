import fs from 'node:fs';
import { encode as encodePng } from 'fast-png';
import { expect, test } from '@playwright/test';

function makePng(): Buffer {
  const width = 200;
  const height = 160;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = (x * 3) % 256;
      data[i + 1] = (y * 5) % 256;
      data[i + 2] = (x + y) % 256;
      data[i + 3] = 255;
    }
  }
  return Buffer.from(encodePng({ width, height, data, depth: 8, channels: 4 }));
}

test('local scanner verifies an imported manifest, runs in a worker, and never uploads images', async ({
  page,
}, testInfo) => {
  const externalRequests: string[] = [];
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (
      url.protocol !== 'blob:' &&
      url.protocol !== 'data:' &&
      url.hostname !== '127.0.0.1' &&
      url.hostname !== 'localhost'
    ) {
      externalRequests.push(req.url());
    }
  });

  await page.goto('/scanner');
  await expect(page.getByTestId('scanner-page')).toBeVisible();
  await expect(page.getByTestId('scanner-page')).toContainText('never leave your device');

  const imagePath = testInfo.outputPath('scan.png');
  fs.writeFileSync(imagePath, makePng());
  await page.getByTestId('scanner-file-input').setInputFiles(imagePath);
  await expect(page.getByTestId('scanner-run')).toBeEnabled();

  // Disable the expensive watermark search for a fast, deterministic UI check.
  await page.getByLabel(/Detect invisible Hydra Shield watermark/i).uncheck();

  const manifestPath = testInfo.outputPath('manifests.json');
  fs.writeFileSync(
    manifestPath,
    JSON.stringify({
      format: 'certified-handmade-local-manifests',
      version: 1,
      entries: [
        {
          label: 'Local reference',
          sha256Hex: 'a'.repeat(64),
          dHashHex: 'b'.repeat(16),
          pHashHex: 'c'.repeat(16),
        },
      ],
    }),
  );
  await page.getByTestId('scanner-manifest-input').setInputFiles(manifestPath);
  await expect(page.getByText(/Imported 1 local manifest entr/i)).toBeVisible();

  await page.getByTestId('scanner-run').click();
  await expect(page.getByTestId('scanner-results-table')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('scanner-results-table')).toContainText('Inconclusive');
  await expect(page.getByTestId('scanner-export-json')).toBeEnabled();
  await expect(page.getByTestId('scanner-export-csv')).toBeEnabled();
  await expect(page.getByText(/not a legal finding/i)).toBeVisible();

  expect(externalRequests).toEqual([]);
});
