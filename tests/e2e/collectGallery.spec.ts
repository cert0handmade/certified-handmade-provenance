import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

test.use({ serviceWorkers: 'block', locale: 'en-US' });
test.beforeEach(async ({ context, baseURL }) => {
  await context.addInitScript(() => {
    localStorage.setItem('chm_interactive_tutorial_seen_v1', 'skipped');
    localStorage.setItem('chm_gdpr_consent_v1', JSON.stringify({ status: 'rejected', updatedAt: new Date().toISOString(), version: 1 }));
  });
  await context.route('**/*', route => route.request().url().startsWith(`${baseURL}/`) ? route.continue() : route.abort());
  await context.routeWebSocket(/.*/, socket => socket.close());
});

async function add(page: Page, name: string) {
  await page.getByTestId('collect-add-toggle').click();
  await page.getByLabel('Artwork page URL').fill('https://artist.example.org/work');
  await page.getByLabel('Public image, GIF or video URL').fill(`https://media.example.org/${name}.png`);
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await page.getByLabel('Title (optional)').fill(name);
  await page.getByTestId('collect-confirm-save').click();
  await expect(page.locator('article').filter({ hasText: name })).toHaveCount(1);
}

test('remote image requires consent, survives refusal and opens without referrer', async ({ page }) => {
  const requests: Array<string | undefined> = [];
  await page.route('https://media.example.org/**', route => {
    requests.push(route.request().headers().referer);
    if (requests.length === 1) return route.fulfill({ status: 403 });
    return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#356256"/><circle cx="200" cy="150" r="85" fill="#f0c277"/></svg>' });
  });
  await page.goto('/collect');
  await add(page, 'Autumn');
  await page.reload();
  const card = page.locator('article');
  await expect(card).toContainText('Autumn');
  expect(requests).toEqual([]);
  await card.getByText('Allow media.example.org').click();
  await expect(card.getByRole('link')).toHaveAttribute('href', 'https://artist.example.org/work');
  await card.getByText('Retry image').click();
  await expect.poll(() => card.locator('img').evaluate(el => (el as HTMLImageElement).naturalWidth)).toBe(400);
  await card.getByRole('button', { name: 'Enlarge: Autumn' }).click();
  await expect(page.getByRole('dialog', { name: 'Autumn' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card.getByRole('button', { name: 'Enlarge: Autumn' })).toBeFocused();
  expect(requests.every(r => r === undefined)).toBeTruthy();
  await page.getByText('Stop all images').click();
  await expect(card.locator('img')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});

test('encrypted offline download and merge restore images without fetching them', async ({ page, context }) => {
  await page.goto('/collect');
  await add(page, 'Spring');
  await context.setOffline(true);
  const secret = 'long passphrase 日本語';
  await page.getByLabel('New passphrase').fill(secret);
  await page.getByLabel('Confirm passphrase').fill(secret);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export encrypted' }).click();
  const file = await (await download).path();
  const bytes = readFileSync(file);
  expect(bytes.subarray(0, 8).toString()).toBe('CHMSAVE1');
  expect(bytes.includes('media.example.org')).toBeFalsy();
  await page.locator('article').getByText('Details').click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByText('Confirm removal').click();
  await expect(page.locator('article')).toHaveCount(0);
  await page.getByLabel('Encrypted backup file').setInputFiles(file);
  await page.getByLabel('Restore passphrase').fill(secret);
  await page.getByRole('button', { name: 'Preview encrypted backup' }).click();
  await expect(page.locator('article')).toHaveCount(0);
  await page.getByRole('button', { name: 'Confirm merge' }).click();
  await expect(page.locator('article')).toContainText('Allow media.example.org');
  await expect(page.locator('article img')).toHaveCount(0);
});

test('different images on one page can be removed and restored together', async ({ page }) => {
  await page.goto('/collect');
  await add(page, 'First');
  await add(page, 'Second');
  await page.getByRole('button', { name: 'Select works' }).click();
  await page.getByLabel('Select First').check();
  await page.getByLabel('Select Second').check();
  await page.getByText('Remove selected (2)').click();
  await page.getByText('Confirm removal').click();
  await expect(page.locator('article')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo removal' }).click();
  await expect(page.locator('article')).toHaveCount(2);
  await page.reload();
  await expect(page.locator('article')).toHaveCount(2);
});

test('GIF thumbnail shows a play placeholder and loads only after clicking', async ({ page }) => {
  const requests: string[] = [];
  await page.route('https://media.example.org/anim.gif', route => {
    requests.push(route.request().url());
    return route.fulfill({
      contentType: 'image/gif',
      body: Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64'),
    });
  });
  await page.goto('/collect');
  await page.getByTestId('collect-add-toggle').click();
  await page.getByLabel('Artwork page URL').fill('https://artist.example.org/work');
  await page.getByLabel('Public image, GIF or video URL').fill('https://media.example.org/anim.gif');
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await page.getByLabel('Title (optional)').fill('Animated');
  await page.getByTestId('collect-confirm-save').click();
  const card = page.locator('article').filter({ hasText: 'Animated' });
  await expect(card).toHaveCount(1);
  await expect(card.getByText('Allow media.example.org')).toBeVisible();
  expect(requests).toEqual([]);
  await card.getByText('Allow media.example.org').click();
  await expect(card.getByRole('button', { name: 'Play GIF: Animated' })).toBeVisible();
  expect(requests).toEqual([]);
  await card.getByRole('button', { name: 'Play GIF: Animated' }).click();
  const dialog = page.getByRole('dialog', { name: 'Animated' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('img')).toBeVisible();
  await expect.poll(() => requests.length).toBe(1);
});

test('10k local images: paged render, search and encrypted download', async ({ page, context }) => {
  test.setTimeout(90000);
  await page.goto('/collect');
  await expect(page.getByLabel('New passphrase')).toBeVisible();
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('chm-collect-v1');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('bookmarks', 'readwrite');
      const bookmarks = tx.objectStore('bookmarks');
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
      for (let i = 0; i < 10000; i++) {
        const url = `https://artist.example.org/post/${i}`;
        const imageUrl = `https://media.example.org/art/${i}.png`;
        const addedAt = 1700000000 + i;
        const createdAt = new Date(addedAt * 1000).toISOString();
        bookmarks.add({ id: crypto.randomUUID(), addedAt, createdAt, updatedAt: createdAt,
          tags: ['ink'], rooms: [], title: `作品 ${i}`, creatorLabel: 'Artist', source: 'manual',
          schemaVersion: 1, url, imageUrl, dedupKey: `${url} ${imageUrl}` });
      }
    };
  }));
  const cdp = context.browser()?.browserType().name() === 'chromium' ? await context.newCDPSession(page) : null;
  const start = performance.now();
  await page.reload();
  await page.locator('article').nth(49).waitFor();
  const rendered = performance.now();
  await expect(page.locator('article')).toHaveCount(50);
  const heap = await cdp?.send('Runtime.getHeapUsage');
  const search = performance.now();
  await page.getByRole('searchbox', { name: 'Search', exact: true }).fill('作品 1234');
  await page.locator('article').filter({ hasText: '作品 1234' }).waitFor();
  const found = performance.now();
  await expect(page.locator('article')).toHaveCount(1);
  await page.getByLabel('New passphrase').fill('synthetic test data');
  await page.getByLabel('Confirm passphrase').fill('synthetic test data');
  const download = page.waitForEvent('download');
  const save = performance.now();
  await page.getByRole('button', { name: 'Export encrypted' }).click();
  const result = await (await download).path();
  console.log({ renderMs: rendered - start, heapMiB: heap && heap.usedSize / 1048576, searchMs: found - search,
    exportMs: performance.now() - save, bytes: readFileSync(result).length });
});
