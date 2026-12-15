import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const vectors = JSON.parse(readFileSync('tests/vectors/protocol-vectors.json', 'utf8')).proofVectors;
const token = vectors.find((v: {expectedValid: boolean}) => v.expectedValid).proofBase64Url;

test.use({ serviceWorkers: 'block', locale: 'en-US' });
test.beforeEach(async ({ context, baseURL }) => {
  await context.addInitScript(() => {
    localStorage.setItem('chm_interactive_tutorial_seen_v1', 'skipped');
    localStorage.setItem('chm_gdpr_consent_v1', JSON.stringify({ status: 'rejected', updatedAt: new Date().toISOString(), version: 1 }));
  });
  await context.route('**/*', route => route.request().url().startsWith(`${baseURL}/`) ? route.continue() : route.abort());
  await context.routeWebSocket(/.*/, socket => socket.close());
});

test('save, undo and reopen the original proof without duplicating it', async ({ page }) => {
  await page.goto(`/verify#proof=${token}`, { waitUntil: 'networkidle' });
  const save = page.getByTestId('collect-save');
  await expect(save).toBeEnabled();
  const calls: string[] = [];
  page.on('request', r => calls.push(r.resourceType()));
  page.on('websocket', () => calls.push('websocket'));
  await save.click();
  await page.getByTestId('collect-undo').click();
  await save.click();
  await expect(page.getByTestId('collect-undo')).toBeVisible();
  expect(calls).toEqual([]);
  await page.reload();
  await expect(page.getByTestId('collect-saved')).toBeVisible();
  await expect(page.getByTestId('collect-undo')).toHaveCount(0);
  await page.getByTestId('collect-open').click();
  await expect(page.locator('article a[href*="#proof="]')).toHaveAttribute('href', `/verify#proof=${token}`);
  const stored = await page.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open('chm-collect-v1');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(['proofs', 'bookmarks']);
      const proofs = tx.objectStore('proofs').getAll();
      const rows = tx.objectStore('bookmarks').getAll();
      tx.oncomplete = () => {
        resolve({ stores: [...db.objectStoreNames], tokens: proofs.result.map(bytes =>
          btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')),
          fields: rows.result.map(row => Object.keys(row).sort()) });
        db.close();
      };
    };
  }));
  expect(stored).toEqual({ stores: ['bookmarks','proofs'], tokens: [token], fields: [['addedAt','id','proofDigest','rooms','workKey']] });
  await page.getByLabel('I agree to save an unencrypted file').check();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export plaintext' }).click();
  const backup = await (await download).path();
  const [record] = JSON.parse(readFileSync(backup, 'utf8')).items;
  expect(Object.keys(record).sort()).toEqual(['addedAt', 'id', 'rooms', 'token']);
  expect(record.token).toBe(token);
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm removal' }).click();
  await expect(page.locator('article')).toHaveCount(0);
  await page.getByLabel('Import file').setInputFiles(backup);
  await page.getByRole('button', { name: 'Confirm import' }).click();
  await expect(page.locator('article a')).toHaveAttribute('href', `/verify#proof=${token}`);
});

test('Collect is reachable from simple, advanced, and footer navigation', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.getByTestId('nav-pillar-collect').click();
  await expect(page).toHaveURL(/\/collect$/);
  await expect(page.getByRole('heading', { name: 'CHM Collect' })).toBeVisible();
  await expect(page.getByTestId('footer-collect-link')).toBeVisible();
  await page.getByTestId('header-mode-toggle-advanced').click();
  await expect(page.getByTestId('cockpit-collect-link')).toBeVisible();
  await page.getByTestId('cockpit-collect-link').click();
  await expect(page).toHaveURL(/\/collect$/);
});

test('stale Undo cannot delete a work edited in a second tab', async ({ page, context }) => {
  await page.goto(`/verify#proof=${token}`);
  await page.getByTestId('collect-save').click();
  await expect(page.getByTestId('collect-undo')).toBeVisible();
  const other = await context.newPage();
  await other.goto('/collect');
  await other.getByRole('button', { name: 'Edit rooms' }).click();
  await other.getByLabel('Room names').fill('Keep');
  await other.getByRole('button', { name: 'Save rooms' }).click();
  await expect(other.locator('article')).toContainText('Keep');
  await page.getByTestId('collect-undo').click();
  await expect(page.getByTestId('collect-undo')).toHaveCount(0);
  await other.reload();
  await expect(other.locator('article')).toContainText('Keep');
});

test('tampered proofs abort the entire import; duplicate works are not overwritten', async ({ page }) => {
  await page.goto('/collect');
  const select = (items: unknown[]) => page.getByLabel('Import file').setInputFiles({
    name: 'local.chmcollect.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({version: 1, items})),
  });
  const signed = { id: crypto.randomUUID(), addedAt: 1, rooms: [], token };
  const other = { id: crypto.randomUUID(), addedAt: 2, rooms: [], url: 'https://example.org/work' };
  const bad = Buffer.from(token, 'base64url');
  bad[bad.length - 1] ^= 1;
  await select([other, { ...signed, token: bad.toString('base64url') }]);
  await expect(page.getByText(/Cannot verify this file/)).toBeVisible();
  await select([signed, { ...signed, id: crypto.randomUUID() }]);
  await expect(page.getByText('New: 1 / Duplicates: 1')).toBeVisible();
  await page.getByRole('button', { name: 'Confirm import' }).click();
  await expect(page.locator('article')).toHaveCount(1);
  await select([signed]);
  await expect(page.getByRole('button', { name: 'Confirm import' })).toBeDisabled();
  await select([{ ...signed, rooms: ['Revised'] }]);
  await expect(page.getByText(/Conflicts: 1/)).toBeVisible();
  await page.reload();
  await expect(page.locator('article')).toHaveCount(1);
  await expect(page.locator('article a')).toHaveAttribute('href', `/verify#proof=${token}`);
});

test('a failed second store write rolls back all new bookmarks', async ({ page }) => {
  await page.goto('/collect');
  await page.getByLabel('Artwork URL').fill('https://example.org/kept');
  await page.getByRole('button', { name: 'Add URL' }).click();
  await expect(page.locator('article')).toContainText('kept');
  const items = [
    { id: crypto.randomUUID(), addedAt: 1, rooms: [], url: 'https://example.org/new' },
    { id: crypto.randomUUID(), addedAt: 2, rooms: [], token },
  ];
  await page.getByLabel('Import file').setInputFiles({
    name: 'local.chmcollect.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({version: 1, items})),
  });
  await expect(page.getByText('New: 2 / Duplicates: 0')).toBeVisible();
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...args) {
      if (this.name === 'proofs') throw new DOMException('Test quota', 'QuotaExceededError');
      return add.apply(this, args);
    };
  });
  await page.getByRole('button', { name: 'Confirm import' }).click();
  await expect(page.getByText(/Import failed/)).toBeVisible();
  await page.reload();
  await expect(page.locator('article')).toHaveCount(1);
  await expect(page.locator('article')).toContainText('kept');
});

test('local edits, export, preview and atomic restore make no network calls', async ({ page }) => {
  await page.goto('/collect', { waitUntil: 'networkidle' });
  const calls: string[] = [];
  page.on('request', r => { if (/^https?:/.test(r.url())) calls.push(r.resourceType()); });
  page.on('websocket', () => calls.push('websocket'));
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
  await page.getByLabel('Artwork URL').fill('https://example.org/work');
  await click('Add URL');
  await click('Edit rooms');
  await page.getByLabel('Room names').fill('Ocean');
  await click('Save rooms');
  await expect(page.locator('article')).toContainText('Ocean');
  await page.getByLabel('I agree to save an unencrypted file').check();
  const downloaded = page.waitForEvent('download');
  await click('Export plaintext');
  const path = await (await downloaded).path();
  await click('Remove');
  await click('Confirm removal');
  await expect(page.locator('article')).toHaveCount(0);
  await page.getByLabel('Import file').setInputFiles(path);
  await expect(page.getByRole('button', { name: 'Confirm import' })).toBeVisible();
  await expect(page.locator('article')).toHaveCount(0);
  await click('Confirm import');
  await expect(page.locator('article')).toContainText('Ocean');
  expect(calls).toEqual([]);
  await page.reload();
  await expect(page.locator('article')).toContainText('Ocean');
});

test('Embed preview fetches text only after an explicit click and loads no images', async ({ page }) => {
  await page.route('https://misskey.io/api/notes/show', async route => {
    if (route.request().method() === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'POST',
          'access-control-allow-headers': 'content-type',
        },
      });
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        id: 'aus84r3wx1pv4vw8', text: 'preview text', cw: null,
        createdAt: '2026-12-15T12:10:22.652Z',
        user: { name: 'Yomi', username: 'plushiesdealer', host: null },
        files: [{ type: 'image/webp' }],
      }),
    });
  });
  await page.goto('/collect', { waitUntil: 'networkidle' });
  await page.getByLabel('Artwork URL').fill('https://misskey.io/notes/aus84r3wx1pv4vw8');
  await page.getByRole('button', { name: 'Add URL', exact: true }).click();
  const previewButton = page.getByTestId('note-preview-button');
  await expect(previewButton).toBeVisible();
  await expect(page.getByTestId('note-preview')).toHaveCount(0);
  await previewButton.click();
  const preview = page.getByTestId('note-preview');
  await expect(preview).toContainText('preview text');
  await expect(preview).toContainText('1 attachment(s) (images not loaded)');
  await expect(page.locator('img')).toHaveCount(0);
});
