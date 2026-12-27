import { expect, test } from '@playwright/test';

import { chooseFromNew, readCode, sidebar, skipFirstRun } from './helpers.ts';

test.beforeEach(async ({ context }) => {
  await skipFirstRun(context);
});

test('creates a diagram from a template in the gallery', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('group', { name: 'Diagram preview' })).toBeVisible();
  await chooseFromNew(page, 'From a template…');
  const gallery = page.getByRole('dialog', { name: 'New diagram' });
  await gallery.getByRole('button', { name: /^Charts/ }).click();
  await expect(gallery.getByRole('article')).toHaveCount(2);
  await expect(gallery.locator('[data-state="image"]').first()).toBeVisible();
  await gallery.getByRole('button', { name: 'Use the pie chart example' }).click();
  await expect(gallery).toHaveCount(0);
  await expect.poll(async () => readCode(page)).toMatch(/^pie title Traffic sources/);
  await expect(
    page.getByRole('banner').getByRole('button', { name: 'Traffic sources' }),
  ).toBeVisible();
  await expect(sidebar(page).getByRole('option')).toHaveCount(2);
});
