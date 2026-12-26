import { expect, test } from '@playwright/test';

import { openHistory, sidebar, skipFirstRun } from './helpers.ts';

test.beforeEach(async ({ context }) => {
  await skipFirstRun(context);
});

test.describe('app shell smoke', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  });

  test('loads with the agent panel and the canvas', async ({ page }) => {
    await expect(page.getByRole('banner')).toContainText('Nautink');
    await expect(page.getByRole('complementary', { name: 'Agent' })).toBeVisible();
    await expect(page.getByRole('main', { name: 'Canvas' })).toBeVisible();
  });

  test('opens the history from the title and goes back to the agent', async ({ page }) => {
    await openHistory(page);
    await expect(page.getByRole('complementary', { name: 'History' })).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Agent' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Back to agent' }).click();
    await expect(page.getByRole('complementary', { name: 'Agent' })).toBeVisible();
  });

  test('keeps the sidebar collapsed after a reload', async ({ page }) => {
    await page.getByRole('button', { name: 'Collapse sidebar' }).click();
    await expect(sidebar(page).getByRole('listbox')).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
    await expect(sidebar(page).getByRole('listbox')).toHaveCount(0);
  });

  test('fits its content in the sidebar, even with a long title', async ({ page }) => {
    await sidebar(page).getByRole('option').dblclick();
    await sidebar(page)
      .getByRole('textbox', { name: 'Diagram title' })
      .fill('A long title '.repeat(8));
    await page.keyboard.press('Enter');
    const overflow = await sidebar(page).evaluate((nav) => {
      const right = nav.getBoundingClientRect().right;
      const isOutside = (item: Element): boolean => item.getBoundingClientRect().right > right;
      return [...nav.querySelectorAll('button, input, [role=option], h2')].filter(isOutside).length;
    });
    expect(overflow).toBe(0);
  });

  test('opens the command palette with ⌘K and runs a command', async ({ page }) => {
    await page.keyboard.press('ControlOrMeta+k');
    const palette = page.getByRole('dialog', { name: 'Command palette' });
    await expect(palette).toBeVisible();
    await palette.getByRole('combobox').fill('toggle code');
    await page.keyboard.press('Enter');
    await expect(palette).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Code' })).toBeVisible();
  });

  test('toggles the theme and keeps it after a reload, with no flash', async ({ page }) => {
    const html = page.locator('html');
    await page.getByRole('button', { name: 'Settings' }).click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await settings.getByRole('radio', { name: 'Dark' }).click();
    await expect(html).toHaveClass(/dark/);
    await page.reload({ waitUntil: 'commit' });
    await expect(html).toHaveClass(/dark/);
  });

  test('shows the Claude connection from the health check', async ({ page }) => {
    // Answered here, so the result does not depend on whether the API server is running.
    await page.route('**/api/health', async (route) => {
      await route.fulfill({
        json: {
          claude: { isFound: false, version: null, error: 'claude: command not found' },
          codex: { isFound: true, version: '0.154.0', error: null },
        },
      });
    });
    await page.getByRole('button', { name: 'Settings' }).click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await expect(settings).toContainText('Not connected');
    await expect(settings).toContainText('claude: command not found');
  });
});
