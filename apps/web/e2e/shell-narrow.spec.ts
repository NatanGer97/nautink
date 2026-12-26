import { expect, test } from '@playwright/test';

import { openHistory, skipFirstRun } from './helpers.ts';

import type { Page } from '@playwright/test';

test.beforeEach(async ({ context }) => {
  await skipFirstRun(context);
});

async function openAt(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('group', { name: 'Diagram preview' })).toBeVisible();
}

/** Names of the top bar's controls that stick out of the window. */
async function controlsOutside(page: Page): Promise<string[]> {
  return page.getByRole('banner').evaluate((header) =>
    [...header.querySelectorAll<HTMLElement>('button')]
      .filter((control) => {
        const { left, right } = control.getBoundingClientRect();
        return control.offsetParent !== null && (left < 0 || right > window.innerWidth);
      })
      .map((control) => control.getAttribute('aria-label') ?? control.innerText),
  );
}

for (const width of [390, 768]) {
  test(`should keep every top bar control on screen at ${String(width)} px`, async ({ page }) => {
    await openAt(page, width);
    expect(await controlsOutside(page)).toEqual([]);
    const scrollWidth: number = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBe(width);
  });
}

test('should reach the agent and the history on a phone', async ({ page }) => {
  await openAt(page, 390);
  const title = page.getByRole('banner').getByRole('button', { name: /^Flowchart · / });
  const box = await title.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(44);
  await page.getByRole('button', { name: 'Agent panel' }).click();
  const agent = page.getByRole('dialog', { name: 'Agent' });
  await expect(agent.getByLabel('Message Claude')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(agent).toHaveCount(0);
  await openHistory(page);
});
