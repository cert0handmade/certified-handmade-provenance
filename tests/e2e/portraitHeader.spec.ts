import { expect, test } from '@playwright/test';

for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [820, 1180], [1024, 1366]] as const) {
  test(`portrait header does not cover Create at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/create?hl=de');
    await page.getByTestId('cookie-reject-btn').click();
    await page.getByTestId('header-mode-toggle-advanced').click();
    await expect(page.getByTestId('advanced-cockpit-bar')).toBeVisible();
    const layout = await page.getByRole('banner').evaluate((header) => {
      const brand = header.querySelector('[data-testid="header-brand-link"]')!.getBoundingClientRect();
      const language = header.querySelector('[data-testid="lang-select"]')!.getBoundingClientRect();
      const main = document.querySelector('#main-content')!.getBoundingClientRect();
      const nav = header.querySelector('[data-testid="primary-4-pillar-nav"]')!;
      const visibleLinks = Array.from(nav.querySelectorAll('a')).filter((link) => link.getClientRects().length);
      const navFits = visibleLinks.every((link) => {
        const box = link.getBoundingClientRect();
        return box.left >= brand.right - 1 && box.right <= language.left;
      });
      return { fits: document.documentElement.scrollWidth <= innerWidth + 1 && language.right <= innerWidth,
        navFits, contentBelowHeader: main.top >= header.getBoundingClientRect().bottom,
        sticky: getComputedStyle(header).position === 'sticky' };
    });
    expect(layout).toEqual({ fits: true, navFits: true, contentBelowHeader: true, sticky: false });
  });
}
