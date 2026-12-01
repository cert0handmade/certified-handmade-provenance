import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const FORMSPREE_ENDPOINT = 'https://formspree.io/f/xvkajjzz';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('chm_interactive_tutorial_seen_v1', 'skipped');
    window.localStorage.setItem(
      'chm_gdpr_consent_v1',
      JSON.stringify({ status: 'rejected', updatedAt: new Date().toISOString(), version: 1 }),
    );
  });

  // Never create a real Formspree submission from tests.
  await page.route(FORMSPREE_ENDPOINT, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });
});

test.describe('Footer contact form', () => {
  test('opens from the footer, submits through Formspree, and restores focus on close', async ({
    page,
  }) => {
    await page.goto('/', { waitUntil: 'networkidle' });

    const trigger = page.getByTestId('footer-contact-btn');
    await expect(trigger).toBeVisible();
    await trigger.click();

    const dialog = page.getByTestId('contact-dialog');
    await expect(dialog).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Contact' })).toBeVisible();
    await expect(page.getByLabel(/^Name/)).toBeFocused();

    await page.getByLabel(/^Name/).fill('Jane Doe');
    await page.getByLabel(/^Email/).fill('jane@example.com');
    await page.getByLabel(/^Topic/).selectOption('bug');
    await page.getByLabel(/^Message/).fill('The QR code does not scan on Android.');
    await page.getByRole('checkbox').check();

    const requestPromise = page.waitForRequest(FORMSPREE_ENDPOINT);
    await page.getByRole('button', { name: 'Send message' }).click();
    const request = await requestPromise;
    expect(request.method()).toBe('POST');
    const postBody = request.postData() ?? '';
    expect(postBody).toContain('name="name"');
    expect(postBody).toContain('Jane Doe');
    expect(postBody).toContain('name="_gotcha"');

    await expect(page.getByText('Message sent')).toBeVisible();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test('has no critical or serious accessibility violations while open', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByTestId('footer-contact-btn').click();
    await expect(page.getByTestId('contact-dialog')).toBeVisible();

    const results = await new AxeBuilder({ page })
      .include('[data-testid="contact-dialog"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();

    const blocking = results.violations.filter(
      (violation) => violation.impact === 'critical' || violation.impact === 'serious',
    );
    expect(
      blocking,
      JSON.stringify(
        blocking.map((violation) => ({
          id: violation.id,
          nodes: violation.nodes.map((node) => node.target),
        })),
      ),
    ).toEqual([]);
  });

  test('keeps the spam honeypot out of the keyboard tab order', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByTestId('footer-contact-btn').click();
    await expect(page.getByTestId('contact-dialog')).toBeVisible();

    for (let i = 0; i < 18; i += 1) {
      await page.keyboard.press('Tab');
      const activeId = await page.evaluate(
        () =>
          document.activeElement?.id ||
          document.activeElement?.getAttribute('data-testid') ||
          document.activeElement?.tagName ||
          '',
      );
      expect(activeId).not.toBe('contact-gotcha');
    }
  });

  test('fits a narrow mobile viewport without horizontal overflow and closes on Escape', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByTestId('footer-contact-btn').click();

    const dialog = page.getByTestId('contact-dialog');
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    expect(box!.y + box!.height).toBeLessThanOrEqual(844);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(1);

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });
});
