import { expect, test, type Page } from '@playwright/test';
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

async function addUrlViaUi(page: Page, url: string, title = '') {
  const toggle = page.getByTestId('collect-add-toggle');
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  await page.getByLabel('Artwork page URL').fill(url);
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await expect(page.getByTestId('collect-confirm')).toBeVisible();
  if (title) await page.getByLabel('Title (optional)').fill(title);
  await page.getByTestId('collect-confirm-save').click();
  await expect(page.getByTestId('collect-confirm')).toHaveCount(0);
}

async function openDetails(page: Page, index = 0) {
  const article = page.locator('article').nth(index);
  if (await article.getByTestId('collect-details').count() === 0) {
    await article.getByRole('button', { name: 'Details', exact: true }).click();
  }
  return article.getByTestId('collect-details');
}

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
          fields: rows.result.map(row => Object.keys(row).sort()), dedup: rows.result.map(row => row.dedupKey) });
        db.close();
      };
    };
  }));
  expect(stored).toMatchObject({
    stores: ['bookmarks', 'captureReceipts', 'proofs'], tokens: [token],
    fields: [['addedAt', 'createdAt', 'dedupKey', 'id', 'proofDigest', 'rooms', 'schemaVersion', 'source', 'tags', 'updatedAt', 'workKey']],
  });
  expect((stored as { dedup: string[] }).dedup[0]).toMatch(/^chm:[a-f0-9]{64}$/);
  await page.getByLabel('I agree to save an unencrypted file').check();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export plaintext' }).click();
  const backup = await (await download).path();
  const [record] = JSON.parse(readFileSync(backup, 'utf8')).items;
  expect(Object.keys(record).sort()).toEqual(['addedAt', 'createdAt', 'dedupKey', 'id', 'rooms', 'schemaVersion', 'source', 'tags', 'token', 'updatedAt']);
  expect(record.token).toBe(token);
  await openDetails(page);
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
  await expect(page.getByRole('heading', { name: 'My Collection' })).toBeVisible();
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
  const details = await openDetails(other);
  await details.getByRole('button', { name: 'Edit rooms' }).click();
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
  await addUrlViaUi(page, 'https://example.org/kept');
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
  await addUrlViaUi(page, 'https://example.org/work?x=1#frag', 'My work');
  await expect(page.locator('article')).toContainText('My work');
  let details = await openDetails(page);
  await details.getByRole('button', { name: 'Edit rooms' }).click();
  await page.getByLabel('Room names').fill('Ocean');
  await page.getByRole('button', { name: 'Save rooms' }).click();
  await expect(page.locator('article')).toContainText('Ocean');
  await page.getByLabel('I agree to save an unencrypted file').check();
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export plaintext' }).click();
  const path = await (await downloaded).path();
  details = await openDetails(page);
  await details.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm removal' }).click();
  await expect(page.locator('article')).toHaveCount(0);
  await page.getByLabel('Import file').setInputFiles(path);
  await expect(page.getByRole('button', { name: 'Confirm import' })).toBeVisible();
  await expect(page.locator('article')).toHaveCount(0);
  await page.getByRole('button', { name: 'Confirm import' }).click();
  await expect(page.locator('article')).toContainText('Ocean');
  await expect(page.locator('article')).toContainText('My work');
  expect(calls).toEqual([]);
  await page.reload();
  await expect(page.locator('article')).toContainText('Ocean');
});

test('Capture Protocol v1 requires confirmation and does not re-add on reload', async ({ page }) => {
  const captured = 'https://example.org/captured?x=1#part';
  const hash = `v=1&add=${encodeURIComponent(captured)}`;
  await page.goto(`/collect#${hash}`, { waitUntil: 'networkidle' });
  const confirm = page.getByTestId('collect-confirm');
  await expect(confirm).toContainText('https://example.org/captured?x=1#part');
  await expect(confirm).toContainText('example.org');
  await expect(page).toHaveURL(/\/collect$/);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.locator('article')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('article')).toHaveCount(0);

  await page.goto(`/collect#${hash}`, { waitUntil: 'networkidle' });
  await page.getByTestId('collect-confirm-save').click();
  await expect(page.getByText('Saved to your collection.')).toBeVisible();
  await expect(page.locator('article')).toHaveCount(1);
  await expect(page.locator('article')).toContainText('https://example.org/captured?x=1#part');
  await page.reload();
  await expect(page.locator('article')).toHaveCount(1);

  await page.goto(`/collect#${hash}`, { waitUntil: 'networkidle' });
  await page.getByTestId('collect-confirm-save').click();
  await expect(page.getByText('This URL is already in your collection.')).toBeVisible();
  await expect(page.locator('article')).toHaveCount(1);
});

test('rejects an unsafe capture URL and invalid manual input without saving', async ({ page }) => {
  await page.goto('/collect#v=1&add=https%3A%2F%2F127.0.0.1%2Fsecret', { waitUntil: 'networkidle' });
  await expect(page.getByRole('alert').first()).toContainText(/cannot be added/);
  await expect(page.locator('article')).toHaveCount(0);
  await page.getByTestId('collect-add-toggle').click();
  await page.getByLabel('Artwork page URL').fill('http://example.org/insecure');
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await expect(page.getByRole('alert').first()).toContainText(/HTTPS/);
  await page.reload();
  await expect(page.locator('article')).toHaveCount(0);
});

test('edits title, creator, tags and note in details', async ({ page }) => {
  await page.goto('/collect');
  await addUrlViaUi(page, 'https://example.org/details');
  const details = await openDetails(page);
  await details.getByRole('button', { name: 'Edit info' }).click();
  await page.getByLabel('Title (optional)').fill('Artwork title');
  await page.getByLabel('Creator label (optional, user-entered)').fill('Someone');
  await page.getByLabel('Tags (comma separated)').fill('#ink, paper');
  await page.getByLabel('Note (stored on this device only)').fill('private memo');
  await page.getByRole('button', { name: 'Save info' }).click();
  await expect(page.locator('article')).toContainText('Artwork title');
  await expect(page.locator('article')).toContainText('#ink');
  await expect(page.locator('article')).toContainText('private memo');
  await page.getByRole('button', { name: 'Verified', exact: true }).click();
  await expect(page.locator('article')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('article')).toContainText('Artwork title');
  await expect(page.locator('article')).toContainText('private memo');
});

test('migrates v1 bookmarks to v3 without losing existing records', async ({ page }) => {
  let seeded = false;
  await page.route('**/collect', async route => {
    if (!seeded && route.request().resourceType() === 'document') {
      seeded = true;
      return route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><meta charset="utf-8"><script>
          const req = indexedDB.open('chm-collect-v1', 1);
          req.onupgradeneeded = () => {
            const db = req.result;
            const s = db.createObjectStore('bookmarks', { keyPath: 'id' });
            s.createIndex('workKey', 'workKey', { unique: true });
            db.createObjectStore('proofs');
          };
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction(['bookmarks'], 'readwrite');
            const s = tx.objectStore('bookmarks');
            s.add({ id: '11111111-1111-4111-8111-111111111111', addedAt: 1700000000, rooms: ['Old room'], url: 'https://example.org/legacy-one' });
            s.add({ id: '22222222-2222-4222-8222-222222222222', addedAt: 1700000001, rooms: [], url: 'https://example.org/legacy-two' });
            tx.oncomplete = () => { db.close(); location.replace('/collect'); };
          };
        </script>`,
      });
    }
    return route.continue();
  });
  await page.goto('/collect', { waitUntil: 'networkidle' });
  await expect(page.locator('article')).toHaveCount(2);
  const legacy = page.locator('article').filter({ hasText: 'legacy-one' });
  await expect(legacy).toContainText('legacy-one');
  await expect(legacy).toContainText('Old room');
  const info = await page.evaluate(() => new Promise<{ version: number; rows: Array<Record<string, unknown>> }>((resolve, reject) => {
    const req = indexedDB.open('chm-collect-v1');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(['bookmarks']);
      const rows = tx.objectStore('bookmarks').getAll();
      tx.oncomplete = () => { resolve({ version: db.version, rows: rows.result }); db.close(); };
    };
  }));
  expect(info.version).toBe(3);
  expect(info.rows).toHaveLength(2);
  const one = info.rows.find(row => row.id === '11111111-1111-4111-8111-111111111111')!;
  expect(one).toMatchObject({
    rooms: ['Old room'], schemaVersion: 1, source: 'manual', tags: [],
    dedupKey: 'https://example.org/legacy-one', createdAt: '2023-11-14T22:13:20.000Z',
  });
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
  await addUrlViaUi(page, 'https://misskey.io/notes/aus84r3wx1pv4vw8');
  const previewButton = page.getByTestId('note-preview-button');
  await expect(previewButton).toBeVisible();
  await expect(page.getByTestId('note-preview')).toHaveCount(0);
  await previewButton.click();
  const preview = page.getByTestId('note-preview');
  await expect(preview).toContainText('preview text');
  await expect(preview).toContainText('1 attachment(s) (images not loaded)');
  await expect(page.locator('img')).toHaveCount(0);
});
