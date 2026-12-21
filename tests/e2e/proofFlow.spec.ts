import { expect, test } from '@playwright/test';

/**
 * The interactive 3D proof-flow explainer on /tutorial. The scene is decorative
 * motion; the captions and step buttons carry the same information, so these
 * tests cover both the motion and the reduced-motion fallback.
 */
test.describe('3D proof flow explainer', () => {
  test('renders, switches steps, and rotates on drag', async ({ page }) => {
    await page.goto('/tutorial?hl=en');
    await page.getByTestId('cookie-reject-btn').click();

    const scene = page.getByTestId('proof-flow-3d');
    await expect(scene).toBeVisible();
    await expect(scene).toContainText('The artwork stays on this device');

    const world = page.getByTestId('proof-flow-world');
    const before = await world.evaluate((el) => el.getAttribute('style'));

    await page.getByTestId('proof-flow-step-relay').click();
    await expect(scene).toContainText('Nostr relays hold the proof');
    await expect(page.getByTestId('proof-flow-step-relay')).toHaveAttribute('aria-pressed', 'true');

    const stage = page.getByTestId('proof-flow-stage');
    const box = await stage.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await page.mouse.move(box!.x + box!.width / 2 + 90, box!.y + box!.height / 2 - 40, { steps: 6 });
    await page.mouse.up();

    const after = await world.evaluate((el) => el.getAttribute('style'));
    expect(after).not.toBe(before);
  });

  test('stops animation and auto-advance when reduced motion is requested', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto('/tutorial?hl=en');
    await page.getByTestId('cookie-reject-btn').click();

    const scene = page.getByTestId('proof-flow-3d');
    await expect(scene).toBeVisible();
    await expect(scene).toContainText('Animations are paused because reduced motion is enabled');

    // No automatic step change while reduced motion is on.
    const firstStep = await scene.textContent();
    await page.waitForTimeout(4500);
    expect(await scene.textContent()).toBe(firstStep);

    // Manual step selection still works.
    await page.getByTestId('proof-flow-step-sign').click();
    await expect(scene).toContainText('Ed25519 signs the exact bytes');
    await context.close();
  });
});
