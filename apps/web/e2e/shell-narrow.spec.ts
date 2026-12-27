import { expect, test } from '@playwright/test';

import { editCode, openHistory, skipFirstRun } from './helpers.ts';

import type { Page } from '@playwright/test';

test.beforeEach(async ({ context }) => {
  await skipFirstRun(context);
});

async function openAt(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('group', { name: 'Diagram preview' })).toBeVisible();
}

interface SaveStateModule {
  useWorkspaceStore: {
    getState: () => { saveState: string };
    setState: (state: { saveState: string }) => void;
  };
}

/** Shows a failed save, once the save of the last edit is done and cannot overwrite it. */
async function failSave(page: Page): Promise<void> {
  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const modulePath: string = '/src/workspace/use-workspace.ts';
        const workspace: SaveStateModule = (await import(modulePath)) as SaveStateModule;
        const isSaved: boolean = workspace.useWorkspaceStore.getState().saveState === 'saved';
        if (isSaved) {
          workspace.useWorkspaceStore.setState({ saveState: 'error' });
        }
        return isSaved;
      }),
    )
    .toBe(true);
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

test('should keep Not saved and Invalid on a phone, clear of the other controls', async ({
  page,
}) => {
  await openAt(page, 390);
  await editCode(page, 'flowchart TD\n  A -->');
  await expect(page.getByRole('banner').getByRole('img', { name: 'Invalid' })).toBeVisible();
  await failSave(page);
  const banner = page.getByRole('banner');
  await expect(banner.getByText('Not saved')).toBeVisible();
  expect(await controlsOutside(page)).toEqual([]);
  const notSaved = await banner.getByText('Not saved').boundingBox();
  const undo = await banner.getByRole('button', { name: /^Undo/ }).first().boundingBox();
  expect((notSaved?.x ?? 0) + (notSaved?.width ?? 0)).toBeLessThanOrEqual(undo?.x ?? 0);
});

/** The top bar's three groups: how far each runs into the next one on its row, in px. */
async function groupOverlaps(page: Page): Promise<number[]> {
  return page.getByRole('banner').evaluate((header) => {
    const edges = [...(header.firstElementChild?.children ?? [])].map((group) => {
      const rects = [...group.querySelectorAll('button, span')]
        .map((item) => item.getBoundingClientRect())
        .filter((rect) => rect.width > 1);
      return {
        left: Math.min(...rects.map((rect) => rect.left)),
        right: Math.max(...rects.map((rect) => rect.right)),
        top: Math.min(...rects.map((rect) => rect.top)),
        bottom: Math.max(...rects.map((rect) => rect.bottom)),
      };
    });
    return edges.flatMap((edge, index) =>
      edges
        .slice(index + 1)
        .filter((next) => next.top < edge.bottom && edge.top < next.bottom)
        .map((next) => edge.right - next.left),
    );
  });
}

for (const width of [768, 1024, 1440]) {
  test(`should cut a long title before anything else at ${String(width)} px`, async ({ page }) => {
    await openAt(page, width);
    const banner = page.getByRole('banner');
    await banner.getByRole('button', { name: /^Flowchart · / }).click();
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    const title: string = 'Checkout with retries, refunds and a manual review of orders';
    await banner.getByRole('textbox', { name: 'Diagram title' }).fill(title);
    await page.keyboard.press('Enter');
    await expect(banner.getByRole('button', { name: title })).toBeVisible();
    await expect(banner.getByText('Saved')).toBeVisible();
    expect(await controlsOutside(page)).toEqual([]);
    for (const overlap of await groupOverlaps(page)) {
      expect(overlap).toBeLessThanOrEqual(0);
    }
  });
}
