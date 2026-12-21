import { expect, test } from '@playwright/test';

/**
 * Layout-shift guard for the shared app shell.
 *
 * Route pages paint a short skeleton first and their real content later. On a
 * 390x844 phone the footer used to sit at y≈358 inside the first screen, so the
 * later growth pushed it to y≈2,779 and Core Web Vitals recorded CLS 0.58 (up to
 * 1.56 on a colder run). `main#main-content` now reserves a screen of height so
 * the footer starts at or below the fold; the growth then happens off-screen
 * and is not counted as a shift.
 *
 * The assertion is structural (footer position) rather than a CLS number so it
 * is deterministic in CI. `scripts/measure-web-vitals.mjs` is the numeric check.
 */
test('the app shell keeps the footer out of the first screen on short pages', async ({ page }) => {
  // A 404 is deliberately short: nothing below it should hold the footer up.
  await page.goto('/__layout-shift-guard__');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  const layout = await page.evaluate(() => {
    const footer = document.querySelector('footer');
    const main = document.querySelector('main');
    return {
      footerTop: footer ? Math.round(footer.getBoundingClientRect().top) : null,
      mainHeight: main ? Math.round(main.getBoundingClientRect().height) : 0,
      viewportHeight: window.innerHeight,
    };
  });

  expect(layout.footerTop, 'the shell must render a footer').not.toBeNull();
  expect(layout.mainHeight).toBeGreaterThan(layout.viewportHeight * 0.5);
  expect(
    layout.footerTop!,
    `footer starts at ${layout.footerTop}px in a ${layout.viewportHeight}px viewport`,
  ).toBeGreaterThanOrEqual(layout.viewportHeight - 8);
});