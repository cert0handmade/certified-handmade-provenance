import { type BrowserContext, type Page, expect, test } from '@playwright/test';

/**
 * Portrait-phone regressions for the Google Drive integration.
 *
 * 1. The Drive consent gate is a `position: fixed` dialog rendered inside the
 *    page column. A persistent `transform` on the page-enter wrapper used to
 *    re-anchor it to that column, so on a small portrait screen the consent
 *    buttons sat outside the viewport and OAuth could never start.
 * 2. iOS/iPadOS Safari only opens the OAuth popup while the click task is still
 *    running. GIS must therefore be preloaded before `requestAccessToken()`.
 */

// iPhone SE (1st gen) is the tightest common portrait viewport: 320 x 568.
const PORTRAIT = { width: 320, height: 568 };

test.use({
  viewport: PORTRAIT,
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1',
});

const GIS_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';

async function dismissCookieBanner(page: Page): Promise<void> {
  const reject = page.getByTestId('cookie-reject-btn');
  if (await reject.isVisible().catch(() => false)) {
    await reject.click();
  }
}

interface MockDriveFile {
  id: string;
  name: string;
  mimeType: string;
  parents: string[];
  appProperties: Record<string, string>;
  modifiedTime: string;
}

async function installGoogleMocks(context: BrowserContext): Promise<void> {
  // Model Safari's popup rule: the transient activation is only valid during
  // the click task (and its microtasks), never after an awaited network load.
  await context.addInitScript(() => {
    // Pre-record the GDPR choice so the cookie banner never competes with the
    // Drive dialogs (it is intentionally not part of this regression).
    try {
      localStorage.setItem(
        'chm_gdpr_consent_v1',
        JSON.stringify({ status: 'rejected', updatedAt: new Date().toISOString(), version: 1 }),
      );
    } catch {
      /* storage may be unavailable */
    }
    const state = { active: false };
    (window as unknown as { __chmGesture: typeof state }).__chmGesture = state;
    window.addEventListener(
      'click',
      () => {
        state.active = true;
        setTimeout(() => {
          state.active = false;
        }, 0);
      },
      true,
    );
  });

  await context.route('https://accounts.google.com/gsi/client', async (route) => {
    const body = `
      window.google = window.google || {};
      window.google.accounts = window.google.accounts || {};
      window.google.accounts.oauth2 = {
        initTokenClient: function (cfg) {
          return {
            requestAccessToken: function () {
              var gestureOk = Boolean(window.__chmGesture && window.__chmGesture.active);
              window.__chmGisRequests = (window.__chmGisRequests || 0) + 1;
              window.__chmGisLastGestureOk = gestureOk;
              setTimeout(function () {
                if (!gestureOk) {
                  if (cfg.error_callback) cfg.error_callback({ type: 'popup_failed_to_open' });
                  return;
                }
                cfg.callback({
                  access_token: 'portrait-mock-token',
                  expires_in: 3600,
                  scope: '${GIS_SCOPE}',
                  token_type: 'Bearer'
                });
              }, 0);
            }
          };
        },
        hasGrantedAllScopes: function (resp, scope) {
          return Boolean(resp && typeof resp.scope === 'string' && resp.scope.indexOf(scope) !== -1);
        },
        revoke: function (_token, done) { if (done) done(); }
      };
    `;
    await route.fulfill({ status: 200, contentType: 'application/javascript', body });
  });

  const files = new Map<string, MockDriveFile>();
  let nextId = 1;

  await context.route('https://www.googleapis.com/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method().toUpperCase();

    if (url.pathname === '/drive/v3/about') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            displayName: 'Portrait Artist',
            emailAddress: 'portrait@example.com',
            permissionId: 'perm-portrait',
          },
        }),
      });
      return;
    }

    if (url.pathname.startsWith('/upload/drive/v3/files')) {
      const contentType = request.headers()['content-type'] ?? '';
      const boundary = contentType.split('boundary=')[1]?.trim() ?? '';
      const parts = (request.postData() ?? '')
        .split(`--${boundary}`)
        .filter((part) => part.includes('\r\n\r\n'));
      const metadata = JSON.parse(parts[0].split('\r\n\r\n')[1].trim()) as {
        name: string;
        mimeType?: string;
        parents?: string[];
        appProperties?: Record<string, string>;
      };
      const existingId = url.pathname.match(/\/upload\/drive\/v3\/files\/([^/]+)$/);
      const fileId = existingId ? decodeURIComponent(existingId[1]) : `portrait-file-${nextId++}`;
      const existing = files.get(fileId);
      const record: MockDriveFile = {
        id: fileId,
        name: metadata.name,
        mimeType: metadata.mimeType ?? 'application/json',
        parents: metadata.parents ?? existing?.parents ?? ['appDataFolder'],
        appProperties: metadata.appProperties ?? existing?.appProperties ?? {},
        modifiedTime: new Date().toISOString(),
      };
      files.set(fileId, record);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(record),
      });
      return;
    }

    if (url.pathname === '/drive/v3/files' && method === 'POST') {
      const payload = JSON.parse(request.postData() ?? '{}') as {
        name: string;
        mimeType: string;
        parents?: string[];
        appProperties?: Record<string, string>;
      };
      const folder: MockDriveFile = {
        id: `portrait-folder-${nextId++}`,
        name: payload.name,
        mimeType: payload.mimeType,
        parents: payload.parents ?? ['appDataFolder'],
        appProperties: payload.appProperties ?? {},
        modifiedTime: new Date().toISOString(),
      };
      files.set(folder.id, folder);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(folder),
      });
      return;
    }

    if (url.pathname === '/drive/v3/files' && method === 'GET') {
      const query = url.searchParams.get('q') ?? '';
      const parentMatch = query.match(/'([^']+)' in parents/);
      const propertyMatches = Array.from(
        query.matchAll(/appProperties has \{ key='([^']+)' and value='([^']+)' \}/g),
      );
      const list = Array.from(files.values()).filter((file) => {
        if (
          query.includes('application/vnd.google-apps.folder') &&
          file.mimeType !== 'application/vnd.google-apps.folder'
        ) {
          return false;
        }
        if (parentMatch && !file.parents.includes(parentMatch[1])) return false;
        return propertyMatches.every((match) => file.appProperties[match[1]] === match[2]);
      });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ files: list }),
      });
      return;
    }

    const fileMatch = url.pathname.match(/^\/drive\/v3\/files\/([^/]+)$/);
    if (fileMatch) {
      const file = files.get(decodeURIComponent(fileMatch[1]));
      if (!file) {
        await route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ error: { message: 'Not Found' } }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(file),
      });
      return;
    }

    await route.fulfill({ status: 400, contentType: 'application/json', body: '{}' });
  });
}

/** Fails on the pre-fix layout: dialog anchored at y=150 with height 779 on a 568px screen. */
function expectDialogToFillViewport(box: { x: number; y: number; width: number; height: number } | null) {
  expect(box).not.toBeNull();
  expect(box!.y).toBeCloseTo(0, 0);
  expect(box!.x).toBeCloseTo(0, 0);
  expect(box!.width).toBeCloseTo(PORTRAIT.width, 0);
  expect(box!.height).toBeCloseTo(PORTRAIT.height, 0);
}

test.describe('Google Drive on portrait phones', () => {
  test('GalleryDeck consent gate is fully reachable and the OAuth popup keeps the tap gesture', async ({
    page,
    context,
  }) => {
    test.setTimeout(60_000);
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await installGoogleMocks(context);

    // `?sync=1` used to open GalleryDeck's storage modal; it now forwards to
    // the single storage surface at /vault.
    await page.goto('/gallerydeck?sync=1&hl=en');
    await dismissCookieBanner(page);
    await expect(page).toHaveURL(/\/vault/);

    const panel = page.getByTestId('gallery-storage-panel');
    await expect(panel).toBeVisible();

    await page.getByTestId('gallerydeck-connect-drive-btn').click();

    const consent = page.getByTestId('gdrive-risk-consent-modal');
    await expect(consent).toBeVisible();
    expectDialogToFillViewport(await consent.boundingBox());

    // Opening the consent gate preloads Google Identity Services ahead of the tap.
    await page.waitForFunction(() => Boolean((window as unknown as { google?: unknown }).google));

    const confirmButton = page.getByTestId('gdrive-risk-confirm-btn');
    const confirmBox = await confirmButton.boundingBox();
    expect(confirmBox).not.toBeNull();
    // The decision button must be usable without any scrolling on a 320x568 screen.
    expect(confirmBox!.y).toBeGreaterThanOrEqual(0);
    expect(confirmBox!.y + confirmBox!.height / 2).toBeLessThanOrEqual(PORTRAIT.height);

    await page.getByTestId('gdrive-risk-consent-checkbox').check();
    await confirmButton.click();

    // Auth completed and the Drive tier became active in the sync panel.
    await expect(page.getByTestId('gallerydeck-drive-passphrase-input')).toBeVisible();

    const gisCall = await page.evaluate(() => ({
      requests: (window as unknown as { __chmGisRequests?: number }).__chmGisRequests ?? 0,
      gestureOk: (window as unknown as { __chmGisLastGestureOk?: boolean }).__chmGisLastGestureOk,
    }));
    expect(gisCall.requests).toBe(1);
    expect(gisCall.gestureOk).toBe(true);
    expect(pageErrors).toEqual([]);
  });

  test('Storage page connect works on a narrow portrait screen after the Drive card warms GIS', async ({
    page,
    context,
  }) => {
    test.setTimeout(60_000);
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await installGoogleMocks(context);

    await page.goto('/storage?hl=en');
    await dismissCookieBanner(page);

    const driveCard = page.getByTestId('storage-provider-google-drive');
    await expect(driveCard).toBeVisible();
    await driveCard.scrollIntoViewIfNeeded();
    // Any touch/pointer contact with the Drive card warms GIS before Connect.
    await driveCard.tap({ position: { x: 8, y: 8 } });
    await page.waitForFunction(() => Boolean((window as unknown as { google?: unknown }).google));

    await page.getByTestId('drive-connect-btn').tap();
    await expect(page.getByTestId('drive-account-label')).toContainText('Portrait Artist');
    await expect(page.getByTestId('drive-scope-badge')).toContainText('drive.appdata');

    const gestureOk = await page.evaluate(
      () => (window as unknown as { __chmGisLastGestureOk?: boolean }).__chmGisLastGestureOk,
    );
    expect(gestureOk).toBe(true);
    expect(pageErrors).toEqual([]);
  });
});
