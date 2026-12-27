import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import { editCode, skipFirstRun, switchView } from './helpers.ts';

import type { Page, Route } from '@playwright/test';

// The frame on a phone, a tablet and a small laptop: nothing sticks out, the bars that float over
// the canvas keep clear of each other and of a fitted diagram, and panels are sheets.

const FLOW = [
  'flowchart TD',
  '  A([Customer places order]) --> B{In stock?}',
  '  B -->|Yes| C[Reserve items]',
  '  B -->|No| D[Notify customer]',
  '  C --> E[Charge card]',
  '  E --> F([Done])',
].join('\n');

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** The first fit animates for 250 ms. */
const SETTLE_MS = 600;
const MIN_TOUCH_PX = 44;

function frame(type: string, data: Record<string, unknown>): string {
  return `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
}

async function cannedReply(page: Page, code: string): Promise<void> {
  const text = `Done.\n\`\`\`mermaid\n${code}\n\`\`\``;
  await page.route('**/api/chat', async (route: Route) => {
    await route.fulfill({
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
      body: [
        frame('session', { sessionId: 'e2e-session', model: 'sonnet' }),
        frame('delta', { text }),
        frame('done', {
          sessionId: 'e2e-session',
          text,
          isError: false,
          durationMs: 300,
          costUsd: 0,
        }),
      ].join(''),
    });
  });
}

async function openAt(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('group', { name: 'Diagram preview' })).toBeVisible();
  await editCode(page, FLOW);
}

async function showView(page: Page, view: 'View' | 'Edit' | 'Split'): Promise<void> {
  await switchView(page, view);
  const main = page.getByRole('main', { name: 'Canvas' });
  await expect(main.locator('svg .node, .react-flow__node').first()).toBeVisible();
  if (view === 'Split') {
    await expect(main.locator('svg .node').first()).toBeVisible();
    await expect(main.locator('.react-flow__node').first()).toBeVisible();
  }
  await page.waitForTimeout(SETTLE_MS);
}

/** Pairs of floating bars that overlap, and shapes under a bar, by name. */
async function collisions(page: Page): Promise<string[]> {
  return page.getByRole('main', { name: 'Canvas' }).evaluate((main) => {
    const slack = 1;
    const named = (element: Element): { name: string; rect: DOMRect } => ({
      name: element.getAttribute('aria-label') ?? element.textContent.trim().slice(0, 30),
      rect: element.getBoundingClientRect(),
    });
    const hits = (a: DOMRect, b: DOMRect): boolean =>
      a.left < b.right - slack &&
      b.left < a.right - slack &&
      a.top < b.bottom - slack &&
      b.top < a.bottom - slack;
    const bars = [...main.querySelectorAll('[data-floating-bar]')].map(named);
    const shapes = [...main.querySelectorAll('svg .node, .react-flow__node')].map(named);
    const pairs = bars.flatMap((bar, index) =>
      bars.slice(index + 1).map((other) => [bar, other] as const),
    );
    const covered = bars.flatMap((bar) => shapes.map((shape) => [bar, shape] as const));
    const outside = bars.filter(
      ({ rect }) => rect.left < main.getBoundingClientRect().left || rect.right > innerWidth,
    );
    return [
      ...(bars.length === 0 ? ['no floating bars found'] : []),
      ...[...pairs, ...covered]
        .filter(([a, b]) => hits(a.rect, b.rect))
        .map(([a, b]) => `${a.name} / ${b.name}`),
      ...outside.map(({ name }) => `${name} sticks out`),
    ];
  });
}

test.beforeEach(async ({ context }) => {
  await skipFirstRun(context);
});

for (const width of [390, 768, 1024]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`should fit the frame and the floating bars at ${String(width)} px, ${colorScheme}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme });
      await openAt(page, width);
      const title = page.getByRole('banner').getByRole('button', { name: /^Flowchart · / });
      await expect(title).toBeVisible();
      for (const view of ['View', 'Edit', 'Split'] as const) {
        await showView(page, view);
        expect(await collisions(page), view).toEqual([]);
        const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(scrollWidth, view).toBe(width);
      }
      const { violations } = await new AxeBuilder({ page }).withTags([...WCAG_TAGS]).analyze();
      expect(violations.map(({ id }) => id)).toEqual([]);
    });
  }

  test(`should open the right panel as a sheet at ${String(width)} px and give focus back`, async ({
    page,
  }) => {
    await openAt(page, width);
    const button = page.getByRole('button', { name: 'Agent panel' });
    await button.click();
    await expect(page.getByRole('dialog', { name: 'Agent' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(button).toBeFocused();
  });
}

test('should zoom and fit from the zoom bar in Edit', async ({ page }) => {
  await openAt(page, 1024);
  await showView(page, 'Edit');
  const zoomBar = page.getByRole('toolbar', { name: 'Zoom' });
  const before = await zoomBar.innerText();
  await zoomBar.getByRole('button', { name: 'Zoom in' }).click({ timeout: 5000 });
  await expect.poll(async () => zoomBar.innerText()).not.toBe(before);
  await zoomBar.getByRole('button', { name: 'Fit to view' }).click();
  await expect.poll(async () => zoomBar.innerText()).toBe(before);
});

test('should never open a saved panel by itself on a small window', async ({ page }) => {
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.querySelector('[role="dialog"]') !== null) {
        document.documentElement.dataset.sawDialog = 'yes';
      }
    }).observe(document, { childList: true, subtree: true });
  });
  await openAt(page, 1024);
  await expect(page.locator('html')).not.toHaveAttribute('data-saw-dialog');
});

test('should keep a proposal bar clear on a phone, in View and Edit', async ({ page }) => {
  await openAt(page, 390);
  await cannedReply(page, FLOW.replace('[Charge card]', '[Charge the card]'));
  const prompt = page.getByRole('textbox', { name: 'Ask Claude to change this diagram' });
  await prompt.fill('Reword the payment step');
  await prompt.press('Enter');
  const bar = page.getByRole('region', { name: "Claude's proposal" });
  await expect(bar.getByText('Claude proposes 1 change')).toBeVisible({ timeout: 20_000 });
  for (const view of ['View', 'Edit'] as const) {
    await showView(page, view);
    expect(await collisions(page), view).toEqual([]);
  }
  for (const name of ['Reject', /^Accept/]) {
    const box = await bar.getByRole('button', { name }).boundingBox();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
  }
});

for (const width of [390, 1024]) {
  test(`should keep the read-only note clear of the toolbar at ${String(width)} px`, async ({
    page,
  }) => {
    await openAt(page, width);
    await showView(page, 'Edit');
    await editCode(page, `${FLOW}\n  F -->`);
    const note = page.getByRole('main', { name: 'Canvas' }).locator('p[data-floating-bar="top"]');
    await expect(note).toBeVisible();
    await page.getByRole('button', { name: 'Fit to view' }).click();
    await page.waitForTimeout(SETTLE_MS);
    expect(await collisions(page)).toEqual([]);
  });
}

test.describe('on a phone', () => {
  test('should open the sidebar as a sheet, and close it with Escape or a choice', async ({
    page,
  }) => {
    await openAt(page, 390);
    const button = page.getByRole('button', { name: 'Open sidebar' });
    await button.click();
    const sheet = page.getByRole('dialog', { name: 'Sidebar' });
    await expect(sheet.getByRole('option')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(button).toBeFocused();
    await button.click();
    await sheet.getByRole('button', { name: 'New', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Blank diagram' }).click();
    await expect(sheet).toHaveCount(0);
  });

  test('should reach search and settings from the sidebar', async ({ context, page }) => {
    await openAt(page, 390);
    // A slow machine showed Settings closing itself while the palette was still closing.
    const devtools = await context.newCDPSession(page);
    await devtools.send('Emulation.setCPUThrottlingRate', { rate: 3 });
    await page.getByRole('button', { name: 'Open sidebar' }).click();
    const sheet = page.getByRole('dialog', { name: 'Sidebar' });
    await sheet.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
    await page.keyboard.press('Escape');
    await sheet.getByRole('button', { name: 'Search or run a command' }).click();
    const palette = page.getByRole('dialog', { name: 'Command palette' });
    await expect(palette.getByRole('combobox')).toBeFocused();
    await expect(sheet).toHaveCount(0);
    await palette.getByRole('combobox').fill('settings');
    await page.keyboard.press('Enter');
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await settings.getByRole('combobox').first().focus();
    await page.waitForTimeout(SETTLE_MS);
    await expect(settings).toBeVisible();
  });

  test('should make the main controls at least 44 px', async ({ page }) => {
    await openAt(page, 390);
    const small = await page.getByRole('banner').evaluate(
      (header, min) =>
        [...header.querySelectorAll<HTMLElement>('button')]
          .filter((control) => control.getAttribute('aria-label') !== 'Undo history')
          .filter((control) => {
            const { width, height } = control.getBoundingClientRect();
            return width < min || height < min;
          })
          .map((control) => control.getAttribute('aria-label') ?? control.innerText),
      MIN_TOUCH_PX,
    );
    expect(small).toEqual([]);
    const send = await page.getByRole('button', { name: 'Send' }).boundingBox();
    expect(send?.height).toBeGreaterThanOrEqual(MIN_TOUCH_PX);
  });
});
