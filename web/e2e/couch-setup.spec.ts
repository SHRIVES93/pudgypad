import { expect, test, type Page } from '@playwright/test';
import { defaultProfile, mockApp, pro3Target, TOKEN } from './fixture.js';
import { attachGamepad, pressPad } from './gamepad.js';

const identified = '8BitDo Pro 3 (Vendor: 2dc8 Product: 310b)';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const mutations = (state: Awaited<ReturnType<typeof mockApp>>) =>
  state.calls
    .filter(({ parameters }) => Boolean(parameters.operation_id))
    .map(({ action }) => action);

async function tryButton(page: Page) {
  await expect(button(page, 'Try a button')).toBeFocused();
  await pressPad(page, 0);
  await expect(
    page.getByRole('heading', { name: 'Press and release a face button' }),
  ).toBeVisible();
}

test('picking up a Pro 3 goes from first input to Big Picture using only the pad', async ({
  page,
}) => {
  const state = await mockApp(page, { pro3: true, empty: true });
  await attachGamepad(page, identified);
  await page.goto('/#token=' + TOKEN);
  await expect(page.locator('html')).toHaveAttribute('data-zoom', '200');
  await tryButton(page);
  expect(mutations(state)).toEqual([]);
  await pressPad(page, 2);
  const open = button(page, 'Open Big Picture');
  await expect(open).toBeFocused();
  expect(mutations(state)).toEqual(['profile_save']);
  expect(state.calls.find(({ action }) => action === 'profile_save')?.parameters).toMatchObject({
    require_active_pro3: true,
    changes: {
      nickname: 'Pro 3',
      model_id: 'pro-3',
      binding: pro3Target,
      connection_type: 'receiver',
    },
  });
  await pressPad(page, 0);
  await expect.poll(() => mutations(state)).toEqual(['profile_save', 'steam_launch']);
  expect(state.calls.find(({ action }) => action === 'steam_launch')?.parameters).toMatchObject({
    target: pro3Target,
    profile_id: state.profiles[0]!.id,
  });
  await expect.poll(() => state.operations.size).toBe(0);

  await page.reload();
  await expect(open).toBeFocused();
  expect(mutations(state)).toEqual(['profile_save', 'steam_launch']);
  await pressPad(page, 0);
  await expect
    .poll(() => mutations(state))
    .toEqual(['profile_save', 'steam_launch', 'steam_launch']);
  expect(state.observations).toEqual([]);
  await expect.poll(() => state.operations.size).toBe(0);
});

test('an unidentified browser gamepad needs explicit confirmation before linking', async ({
  page,
}) => {
  const state = await mockApp(page, { pro3: true, empty: true });
  await attachGamepad(page);
  await page.goto('/#token=' + TOKEN);
  await tryButton(page);
  await pressPad(page, 3);
  await expect(button(page, 'Use this Pro 3')).toBeFocused();
  expect(mutations(state)).toEqual([]);
  await pressPad(page, 0);
  await expect(button(page, 'Open Big Picture')).toBeFocused();
  expect(mutations(state)).toEqual(['profile_save']);
});

test('B cancels the button check and keeps the player on Home without saving', async ({ page }) => {
  const state = await mockApp(page, { pro3: true, empty: true });
  await attachGamepad(page, identified);
  await page.goto('/#token=' + TOKEN);
  await tryButton(page);
  await pressPad(page, 1);
  await expect(button(page, 'Try a button')).toBeFocused();
  expect(state.profiles).toEqual([]);
  expect(mutations(state)).toEqual([]);
});

test('identical Pro 3 receivers send the player to manual selection', async ({ page }) => {
  const state = await mockApp(page, { pro3: true, secondPro3: true, empty: true });
  await attachGamepad(page, identified);
  await page.goto('/#token=' + TOKEN);
  await expect(button(page, 'Choose a controller')).toBeFocused();
  await pressPad(page, 0);
  await expect(page.getByRole('heading', { name: 'Which controller is yours?' })).toBeVisible();
  expect(mutations(state)).toEqual([]);
});

test('a receiver already linked to another model keeps its existing profile', async ({ page }) => {
  const state = await mockApp(page, { pro3: true });
  const existing = { ...defaultProfile, binding: { ...pro3Target, kind: 'usb' as const } };
  state.profiles = [existing];
  await attachGamepad(page, identified);
  await page.goto('/#token=' + TOKEN);
  await expect(button(page, 'Choose a controller')).toBeFocused();
  await expect(button(page, 'Try a button')).toHaveCount(0);
  expect(state.profiles).toEqual([existing]);
  expect(mutations(state)).toEqual([]);
});

test('a different identified gamepad cannot claim an active Pro 3', async ({ page }) => {
  const state = await mockApp(page, { pro3: true, empty: true });
  await attachGamepad(page, '045e-028e-Microsoft X-Box 360 pad');
  await page.goto('/#token=' + TOKEN);
  await expect(button(page, 'Try a button')).toBeFocused();
  await pressPad(page, 0);
  await expect(button(page, 'Choose a controller')).toBeFocused();
  expect(mutations(state)).toEqual([]);
});

test('losing the receiver during the button check leaves the setup untouched', async ({ page }) => {
  const state = await mockApp(page, { pro3: true, empty: true });
  await attachGamepad(page, identified);
  await page.goto('/#token=' + TOKEN);
  await tryButton(page);
  state.unplugged = true;
  await pressPad(page, 2);
  await expect(button(page, 'Set up a controller').first()).toBeVisible();
  await expect(button(page, 'Cancel button test')).toHaveCount(0);
  expect(state.profiles).toEqual([]);
  expect(mutations(state)).toEqual([]);
});

test('undocking a saved Pro 3 restores the play action without rebinding it', async ({ page }) => {
  const state = await mockApp(page, { pro3: true });
  state.profiles = [
    {
      ...defaultProfile,
      model_id: 'pro-3',
      binding: { ...pro3Target, kind: 'usb' },
      nickname: 'Dad’s Pro 3',
    },
  ];
  state.receiverId = '2dc8:3109';
  await attachGamepad(page, identified);
  await page.goto('/#token=' + TOKEN);
  await expect(page.getByRole('heading', { name: 'Lift your Pro 3' })).toBeVisible();
  await expect(button(page, 'Open Big Picture')).toHaveCount(0);
  state.receiverId = pro3Target.id;
  await expect(button(page, 'Open Big Picture')).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Dad’s Pro 3 is connected.' })).toBeVisible();
  expect(mutations(state)).toEqual([]);
});
