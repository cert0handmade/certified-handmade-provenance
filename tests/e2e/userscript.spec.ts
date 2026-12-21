import { devices, expect, test } from '@playwright/test';
import { renderUserscript } from '../../scripts/build-userscripts.mjs';

/**
 * The iOS Userscripts build used to be byte-identical to the desktop script and
 * did not work in Safari: the app injected it into the page world (blocked by
 * CSP on several artwork sites), waited for readyState "complete" before running,
 * and `window.open()` from an injected script can silently do nothing on iOS.
 *
 * These tests run the generated build in Chromium with an iPhone user agent and
 * assert the behaviour the fix depends on, without an Apple device.
 */

const PAGE_HTML = `<!doctype html><html><head>
  <meta property="og:image" content="https://cdn.example.com/art.jpg">
  <title>Artwork</title></head><body><h1>Work</h1></body></html>`;

async function openArtworkPage(page: import('@playwright/test').Page) {
  await page.route('https://art.example.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: PAGE_HTML }),
  );
  await page.goto('https://art.example.com/work/1');
}

test('iOS build: runs in the content world, sits above Safari’s toolbar, and opens Collect in the same tab', async ({
  browser,
}) => {
  const context = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await context.newPage();
  await openArtworkPage(page);

  const collectRequests: string[] = [];
  await page.route('https://www.certified-handmade.com/**', (route) => {
    collectRequests.push(route.request().url());
    return route.abort();
  });
  let openedPages = 0;
  context.on('page', () => {
    openedPages += 1;
  });

  await page.addScriptTag({ content: renderUserscript('ios') });

  const panel = page.locator('#chm-collect-panel');
  await expect(panel).toBeVisible();

  // 12px would place the buttons under Safari's compact bottom toolbar.
  const bottom = await panel.evaluate((element) => getComputedStyle(element).bottom);
  expect(bottom).toBe('72px');

  // The accessible name is the explanatory aria-label, not the visible text.
  await panel.locator('button').first().click();

  // Same-tab navigation: the request comes from the top-level page and no
  // second tab is created. (The route abort leaves the tab on an error page,
  // so assert on the request rather than page.url().)
  await expect.poll(() => collectRequests.some((url) => url.includes('/collect'))).toBe(true);
  expect(openedPages).toBe(0);

  await context.close();
});

test('desktop build keeps the 12px offset and opens Collect in a new tab', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await openArtworkPage(page);

  await page.route('https://www.certified-handmade.com/**', (route) => route.abort());

  const popup = context.waitForEvent('page');
  await page.addScriptTag({ content: renderUserscript('desktop') });

  const panel = page.locator('#chm-collect-panel');
  await expect(panel).toBeVisible();
  expect(await panel.evaluate((element) => getComputedStyle(element).bottom)).toBe('12px');

  // The accessible name is the explanatory aria-label, not the visible text.
  await panel.locator('button').first().click();
  const opened = await popup;
  await expect.poll(() => opened.url()).toContain('/collect');

  await context.close();
});

test('generated metadata carries the files each manager reads', () => {
  const ios = renderUserscript('ios');
  expect(ios).toMatch(/^\/\/ @run-at\s+document-end$/m);
  expect(ios).toMatch(/^\/\/ @inject-into\s+content$/m);
  expect(ios).toMatch(/^\/\/ @updateURL\s+\S+\.meta\.js$/m);
  expect(ios).toMatch(/^\/\/ @grant\s+none$/m);
  expect(ios).not.toMatch(/\bGM_[A-Za-z]/);

  const desktop = renderUserscript('desktop');
  expect(desktop).toMatch(/^\/\/ @run-at\s+document-idle$/m);
  expect(desktop).not.toMatch(/^\/\/ @inject-into\s+/m);
});