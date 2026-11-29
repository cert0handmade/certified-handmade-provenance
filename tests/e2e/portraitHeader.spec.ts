import { expect, test } from '@playwright/test';

for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [820, 1180], [1024, 1366]] as const) {
  test(`portrait header does not cover Create at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/create?hl=de');
    await page.getByTestId('cookie-reject-btn').click();
    await page.getByTestId('header-mode-toggle-advanced').click();
    await expect(page.getByTestId('advanced-cockpit-bar')).toBeVisible();
    const layout = await page.getByRole('banner').evaluate((header) => {
      const language = header.querySelector('[data-testid="lang-select"]')!.getBoundingClientRect();
      const main = document.querySelector('#main-content')!.getBoundingClientRect();
      const nav = document.querySelector('[data-testid="primary-4-pillar-nav"]');
      const navFits = nav ? nav.getBoundingClientRect().bottom <= main.top + 1 : true;
      return { fits: document.documentElement.scrollWidth <= innerWidth + 1 && language.right <= innerWidth,
        navFits, contentBelowHeader: main.top >= header.getBoundingClientRect().bottom,
        sticky: getComputedStyle(header).position === 'sticky' };
    });
    expect(layout).toEqual({ fits: true, navFits: true, contentBelowHeader: true, sticky: false });
  });
}
