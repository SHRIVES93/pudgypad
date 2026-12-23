import type { Page } from '@playwright/test';

interface TestPad {
  buttons: { pressed: boolean; value: number; touched: boolean }[];
}

export async function attachGamepad(page: Page, id = 'Standard Gamepad') {
  await page.addInitScript((id) => {
    const pad = {
      id,
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false })),
    };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] });
  }, id);
}

export async function pressPad(page: Page, ...buttons: number[]) {
  await page.evaluate(async (buttons) => {
    const pad = navigator.getGamepads()[0] as unknown as TestPad;
    for (const pressed of [true, false]) {
      for (const button of buttons) {
        Object.assign(pad.buttons[button]!, { pressed, touched: pressed, value: Number(pressed) });
      }
      // Let the app poll both the press and release even on a slow CI frame.
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
    }
  }, buttons);
}
