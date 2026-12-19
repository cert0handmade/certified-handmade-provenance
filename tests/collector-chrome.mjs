// node tests/collector-chrome.mjs — no shared server, profile, or external request.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { rolldown } from 'rolldown';

const extension = resolve('connectors/chrome');
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium', headless: true, locale: 'en-US',
  args: ['--enable-unsafe-extension-debugging', `--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});
try {
  const artist = 'https://art.test/page';
  const videoPageUrl = 'https://art.test/video';
  const gallery = 'https://www.certified-handmade.com/collect';
  const requests = [];
  const errors = [];
  context.on('weberror', e => errors.push(e.error().message));
  await context.route(/^https?:/, route => {
    const url = route.request().url();
    requests.push(url);
    if (url === artist) return route.fulfill({ contentType: 'text/html', body:
      '<head><meta property="og:image" content="/a.svg"></head><body>' +
      '<picture><source srcset="/a.svg"><img src="/fallback"></picture><img class="avatar" src="/a.svg"></body>' });
    if (url === videoPageUrl) return route.fulfill({ contentType: 'text/html', body:
      '<body><video width="320" height="240" preload="none" src="/clip.mp4"></video></body>' });
    if (url === 'https://art.test/a.svg') return route.fulfill({ contentType: 'image/svg+xml', body:
      '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="320" height="240"/></svg>' });
    if (url === gallery) return route.fulfill({ contentType: 'text/html', body: '<main>Gallery</main>' });
    return route.abort();
  });
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 5000 });
  const id = new URL(worker.url()).hostname;
  const queue = () => worker.evaluate(async () => (await chrome.storage.local.get({ queue: [] })).queue);
  const page = context.pages()[0];
  await page.goto(artist, { waitUntil: 'networkidle' });
  const badge = page.locator('chm-collector');
  await expect(badge).toHaveCount(0);
  const browserSession = await context.browser().newBrowserCDPSession();
  const { targetInfos: [targetInfo] } = await browserSession.send('Target.getTargets', { filter: [{ type: 'tab' }] });
  await browserSession.send('Extensions.triggerAction', { id, targetId: targetInfo.targetId });
  // Chrome toolbar popups are separate CDP targets, not Playwright tabs.
  const popup = async () => (await browserSession.send('Target.getTargets')).targetInfos
    .find(t => t.url === `chrome-extension://${id}/popup.html`);
  await expect.poll(popup).toBeTruthy();
  const { sessionId } = await browserSession.send('Target.attachToTarget', { targetId: (await popup()).targetId });
  await browserSession.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({
    id: 1, method: 'Runtime.evaluate', params: { userGesture: true, expression: `
      (() => {
        const timer = setInterval(() => {
          const button = document.querySelector('#page');
          if (button && !button.disabled && !document.querySelector('section').hidden) {
            clearInterval(timer);
            button.click();
          }
        }, 50);
      })()`,
    },
  }) });
  await expect.poll(queue).toHaveLength(1);
  const pagePreview = await queue();
  assert.equal(pagePreview[0].item.imageUrl, 'https://art.test/a.svg');
  assert.equal(pagePreview[0].item.pageUrl, artist);
  await worker.evaluate(async () => chrome.storage.local.set({ queue: [] }));
  await expect.poll(queue).toHaveLength(0);
  await browserSession.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({
    id: 1, method: 'Runtime.evaluate', params: { userGesture: true, expression: `
      const press = () => document.querySelector('section:not([hidden]) #site-toggle')?.click();
      if (document.querySelector('section:not([hidden])')) press();
      else new MutationObserver(press).observe(document, { attributes: true, subtree: true });`,
    },
  }) });
  await expect(badge).toHaveCount(1);
  await page.bringToFront();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect.poll(queue).toHaveLength(1);
  const cdp = await context.newCDPSession(page);
  const buttons = async () => (await cdp.send('Accessibility.getFullAXTree')).nodes
    .filter(n => n.role.value === 'button').map(n => n.name.value);
  await expect.poll(buttons).toContain('Undo');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect.poll(queue).toHaveLength(0);
  await expect.poll(buttons).toContain('Collect in CHM');
  await page.mouse.move(200, 120);
  await page.mouse.move(300, 32);
  await expect.poll(() => page.evaluate(() => document.elementFromPoint(300, 32).localName)).toBe('chm-collector');
  await page.mouse.dblclick(300, 32);
  await expect.poll(queue).toHaveLength(1);
  await expect.poll(buttons).toContain('Queued');
  const pending = await queue();
  assert.equal(pending[0].item.imageUrl, 'https://art.test/a.svg');
  assert.equal(pending[0].item.pageUrl, artist);
  assert.deepEqual(requests, [artist, 'https://art.test/a.svg']);

  const web = await context.newPage();
  await web.goto(gallery);
  const bundle = await rolldown({ input: 'src/core/collect/bridge.ts', resolve: { extensions: ['.ts', '.js', '.mjs'] } });
  const { output } = await bundle.generate({ format: 'iife', name: 'collector', codeSplitting: false });
  await bundle.close();
  await web.addScriptTag({ content: output[0].code });
  await web.evaluate(() => {
    window.results = [];
    window.stopCollector = collector.connectCollector(() => results.push('saved'), () => results.push('error'));
  });
  await web.bringToFront();
  const galleryTarget = (await browserSession.send('Target.getTargets', { filter: [{ type: 'tab' }] })).targetInfos
    .find(t => t.url === gallery);
  assert.ok(galleryTarget, 'gallery target should exist');
  await browserSession.send('Extensions.triggerAction', { id, targetId: galleryTarget.targetId });
  await expect.poll(popup).toBeTruthy();
  const galleryPopup = await popup();
  const { sessionId: gallerySessionId } = await browserSession.send('Target.attachToTarget', { targetId: galleryPopup.targetId });
  await browserSession.send('Target.sendMessageToTarget', { sessionId: gallerySessionId, message: JSON.stringify({
    id: 1, method: 'Runtime.evaluate', params: { userGesture: true, expression: `
      (() => {
        const timer = setInterval(() => {
          const button = document.querySelector('#sync');
          if (button && !button.disabled && !document.querySelector('#gallery-sync').hidden) {
            clearInterval(timer);
            button.click();
          }
        }, 50);
      })()`,
    },
  }) });
  await expect.poll(() => web.evaluate(() => results)).toEqual(['saved']);
  await expect.poll(queue).toHaveLength(0);
  await browserSession.send('Target.closeTarget', { targetId: galleryPopup.targetId }).catch(() => {});
  await page.bringToFront();
  await expect.poll(buttons).toContain('Saved in gallery');
  const bookmarks = () => web.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('chm-collect-v1');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const items = db.transaction('bookmarks').objectStore('bookmarks').getAll();
      items.onsuccess = () => resolve(items.result);
      db.close();
    };
  }));
  const rows = await bookmarks();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].imageUrl, pending[0].item.imageUrl);
  assert.deepEqual(requests, [artist, 'https://art.test/a.svg', gallery]);
  assert.deepEqual(errors, []);
  const videoPage = await context.newPage();
  await videoPage.goto(videoPageUrl, { waitUntil: 'networkidle' });
  await videoPage.bringToFront();
  const videoTarget = (await browserSession.send('Target.getTargets', { filter: [{ type: 'tab' }] })).targetInfos
    .find(t => t.url === videoPageUrl);
  assert.ok(videoTarget, 'video page target should exist');
  await browserSession.send('Extensions.triggerAction', { id, targetId: videoTarget.targetId });
  await expect.poll(popup).toBeTruthy();
  const videoPopup = await popup();
  const { sessionId: videoSessionId } = await browserSession.send('Target.attachToTarget', { targetId: videoPopup.targetId });
  await browserSession.send('Target.sendMessageToTarget', { sessionId: videoSessionId, message: JSON.stringify({
    id: 1, method: 'Runtime.evaluate', params: { userGesture: true, expression: `
      (() => {
        const timer = setInterval(() => {
          const button = document.querySelector('#page');
          if (button && !button.disabled && !document.querySelector('section').hidden) {
            clearInterval(timer);
            button.click();
          }
        }, 50);
      })()`,
    },
  }) });
  await expect.poll(queue).toHaveLength(1);
  const videoCapture = await queue();
  assert.equal(videoCapture[0].item.imageUrl, 'https://art.test/clip.mp4');
  assert.equal(videoCapture[0].item.pageUrl, videoPageUrl);
  console.log('Unpacked Chrome collector: page preview → activeTab → picture → queue → gallery → IndexedDB → ACK passed');
} finally {
  await context.close();
}
