import { test, expect } from '@playwright/test';
import { mockApp, TOKEN } from './fixture.js';
import { attachGamepad, pressPad } from './gamepad.js';

test('a gamepad can pass, edit, cancel and leave a select at TV size', async ({ page }) => {
  await attachGamepad(page);
  await mockApp(page);
  await page.goto('/#token=' + TOKEN);
  const refresh = page.getByRole('button', { name: 'Refresh current state' });
  const size = page.getByRole('combobox', { name: 'Interface size' });
  await expect(refresh).toBeEnabled();
  await refresh.focus();
  await pressPad(page, 14);
  await expect(size).toBeFocused();
  await pressPad(page, 15);
  await expect(refresh).toBeFocused();
  await expect(size).toHaveValue('200');

  await pressPad(page, 14);
  await pressPad(page, 0);
  await pressPad(page, 12);
  await expect(page.getByRole('status').filter({ hasText: '150% · D-pad' })).toBeVisible();
  await expect(size).toHaveValue('200');
  await pressPad(page, 0, 1); // Cancel wins when buttons arrive in one poll.
  await expect(size).toBeFocused();
  await expect(size).toHaveValue('200');
  await expect(page.getByText('150% · D-pad', { exact: false })).toHaveCount(0);

  await pressPad(page, 0);
  await pressPad(page, 12);
  await pressPad(page, 0);
  await expect(page.locator('html')).toHaveAttribute('data-zoom', '150');
  await expect(size).toBeFocused();
  await pressPad(page, 15);
  await expect(refresh).toBeFocused();

  await pressPad(page, 14);
  await pressPad(page, 0);
  await pressPad(page, 12);
  await page.keyboard.press('ArrowDown');
  await expect(size).toHaveValue('200');
  await expect(page.getByText('D-pad to choose', { exact: false })).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await pressPad(page, 0);
  await expect(page.getByRole('status').filter({ hasText: 'D-pad to choose' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
});
