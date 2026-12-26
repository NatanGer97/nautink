import { expect, test } from '@playwright/test';

import { canvasNode, editCode, readCode, skipFirstRun, switchView } from './helpers.ts';

import type { ChatRequest } from '@nautink/contracts/chat';
import type { Locator, Page, Route } from '@playwright/test';

// PRD §4.1: selection-aware prompts. Claude is never called: `/api/chat` is answered with a canned
// reply, and each request body is recorded so the test can check the selection it carried.

const FLOW = 'flowchart TD\n  A[Start] --> B[Check]\n  B --> C[Done]\n';

function frame(type: string, data: Record<string, unknown>): string {
  return `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
}

const NO_CHANGE: string = [
  frame('session', { sessionId: 'e2e-session', model: 'sonnet' }),
  frame('delta', { text: 'Nothing to change.' }),
  frame('done', {
    sessionId: 'e2e-session',
    text: 'Nothing to change.',
    isError: false,
    durationMs: 300,
    costUsd: 0,
  }),
].join('');

async function recordChat(page: Page): Promise<ChatRequest[]> {
  const requests: ChatRequest[] = [];
  await page.route('**/api/chat', async (route: Route) => {
    requests.push(route.request().postDataJSON() as ChatRequest);
    await route.fulfill({
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
      body: NO_CHANGE,
    });
  });
  return requests;
}

async function openInEdit(page: Page, view: 'Edit' | 'Split' = 'Edit'): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('group', { name: 'Diagram preview' })).toBeVisible();
  await editCode(page, FLOW);
  await switchView(page, view);
  await expect(canvasNode(page, 'A')).toBeVisible();
  // The first fit animates for 250 ms; let it settle before clicking.
  await page.waitForTimeout(400);
}

/** Selects A and B: a click, then a Shift-click (React Flow reads Shift from its key store). */
async function selectAandB(page: Page): Promise<void> {
  await canvasNode(page, 'A').click();
  await page.keyboard.down('Shift');
  await canvasNode(page, 'B').click();
  await page.keyboard.up('Shift');
}

function composerChip(page: Page): Locator {
  return page.getByRole('complementary').getByTestId('selection-chip');
}

async function sendFromComposer(page: Page, text: string): Promise<void> {
  const composer = page.getByLabel('Message Claude');
  await composer.fill(text);
  await composer.press('ControlOrMeta+Enter');
  await expect(composer).toHaveValue('');
  await expect(page.getByText('Nothing to change.').last()).toBeVisible();
}

function messageBoxes(page: Page): Locator {
  return page
    .getByLabel('Message Claude')
    .or(page.getByRole('textbox', { name: 'Ask Claude to change this diagram' }));
}

test.beforeEach(async ({ context }) => {
  await skipFirstRun(context);
});

test.describe('selection-aware prompts', () => {
  test('the composer chip sends the selection, and not once removed', async ({ page }) => {
    const requests = await recordChat(page);
    await openInEdit(page);
    await selectAandB(page);
    await expect(composerChip(page)).toHaveText('2 nodes selected');
    await sendFromComposer(page, 'Make these rounded');
    expect(requests.at(-1)?.selection).toEqual({
      ids: ['A', 'B'],
      labels: ['Start', 'Check'],
      kinds: ['node', 'node'],
    });
    await composerChip(page).getByRole('button', { name: 'Remove “2 nodes selected”' }).click();
    await expect(composerChip(page)).toHaveCount(0);
    await sendFromComposer(page, 'Make everything rounded');
    expect(requests.at(-1)?.selection).toBeNull();
  });

  test('should keep one message box under both tabs, and the draft when the panel closes', async ({
    page,
  }) => {
    await openInEdit(page);
    await page.getByLabel('Message Claude').fill('Add a timeout');
    await selectAandB(page);
    await expect(page.getByRole('complementary', { name: 'Details' })).toBeVisible();
    await expect(messageBoxes(page)).toHaveCount(1);
    await page.getByRole('tab', { name: 'Agent' }).click();
    await expect(page.getByRole('complementary', { name: 'Agent' })).toBeVisible();
    await expect(messageBoxes(page)).toHaveCount(1);
    await expect(messageBoxes(page)).toHaveValue('Add a timeout');
    await page.getByRole('button', { name: 'Close panel' }).click();
    await expect(messageBoxes(page)).toHaveCount(1);
    await expect(messageBoxes(page)).toHaveValue('Add a timeout');
  });

  test('should group the selection from Details', async ({ page }) => {
    await openInEdit(page);
    await selectAandB(page);
    const inspector = page.getByRole('region', { name: 'Inspector' });
    await inspector.getByRole('button', { name: 'Group', exact: true }).click();
    await expect.poll(async () => readCode(page)).toContain('subgraph');
    await expect(composerChip(page)).toHaveText('1 group selected');
  });

  test('should show the chip in the prompt bar while the panel is closed in Split', async ({
    page,
  }) => {
    await openInEdit(page, 'Split');
    await page.getByRole('button', { name: 'Close panel' }).click();
    await canvasNode(page, 'C').click();
    await expect(page.getByRole('complementary')).toHaveCount(0);
    const bar = page.getByLabel('Ask Claude to change this diagram').locator('..');
    await expect(bar.getByTestId('selection-chip')).toHaveText('1 node selected');
    await page.getByRole('button', { name: 'Agent panel' }).click();
    const details = page.getByRole('complementary', { name: 'Details' });
    await expect(details.getByRole('region', { name: 'Inspector' })).toBeVisible();
  });
});
