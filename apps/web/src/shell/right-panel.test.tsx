import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { showFirstRun } from '../../tests/history-fixtures.ts';
import { App } from '../app.tsx';
import { useUiStore } from '../state/ui-store.ts';

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function renderApp(): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByRole('group', { name: 'Diagram preview' });
  return user;
}

function toggle(): HTMLElement {
  return within(screen.getByRole('banner')).getByRole('button', { name: 'Agent panel' });
}

describe('RightPanel', () => {
  it('should follow the canvas, with the agent open by default', async () => {
    await renderApp();
    const canvas = screen.getByRole('main', { name: 'Canvas' });
    const panel = screen.getByRole('complementary', { name: 'Agent' });
    const position: number = canvas.compareDocumentPosition(panel);
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('should hide and show from the top bar button', async () => {
    const user = await renderApp();
    expect(toggle().getAttribute('aria-pressed')).toBe('true');
    await user.click(toggle());
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(toggle().getAttribute('aria-pressed')).toBe('false');
    await user.click(toggle());
    expect(screen.getByRole('complementary', { name: 'Agent' })).toBeTruthy();
  });

  it('should go back from the history to the agent', async () => {
    useUiStore.getState().setRightPanel('history');
    const user = await renderApp();
    const history = screen.getByRole('complementary', { name: 'History' });
    await user.click(within(history).getByRole('button', { name: 'Back to agent' }));
    expect(screen.getByRole('complementary', { name: 'Agent' })).toBeTruthy();
  });

  it('should leave the first-run screen when it is opened', async () => {
    showFirstRun();
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('main', { name: 'Get started' });
    await user.click(toggle());
    expect(await screen.findByRole('main', { name: 'Canvas' })).toBeTruthy();
    expect(screen.getByRole('complementary', { name: 'Agent' })).toBeTruthy();
  });

  it('should keep one message box, with the model, under both tabs', async () => {
    const user = await renderApp();
    const box = screen.getByLabelText('Message Claude');
    box.focus();
    await user.keyboard('Add a step');
    for (const name of ['Details', 'Agent']) {
      act(() => {
        screen.getByRole('tab', { name }).focus();
      });
      const panel = screen.getByRole('complementary', { name });
      expect(within(panel).getByLabelText('Message Claude')).toBe(box);
      expect(within(panel).getByRole('button', { name: 'Model: Default' })).toBeTruthy();
      expect(screen.queryByLabelText('Ask Claude to change this diagram')).toBeNull();
    }
    expect(box).toHaveProperty('value', 'Add a step');
  });

  it('should move the draft to the canvas prompt bar when it closes', async () => {
    const user = await renderApp();
    screen.getByLabelText('Message Claude').focus();
    await user.keyboard('Add a step');
    await user.click(screen.getByRole('button', { name: 'Close panel' }));
    expect(screen.queryByLabelText('Message Claude')).toBeNull();
    const promptBar = screen.getByLabelText('Ask Claude to change this diagram');
    expect(promptBar).toHaveProperty('value', 'Add a step');
  });

  it('should show the conversation when a message is sent from Details', async () => {
    const user = await renderApp();
    act(() => {
      screen.getByRole('tab', { name: 'Details' }).focus();
    });
    const box = screen.getByLabelText('Message Claude');
    box.focus();
    await user.keyboard('Add a step{Enter}');
    expect(screen.getByRole('complementary', { name: 'Agent' })).toBeTruthy();
    expect(document.activeElement).toBe(box);
  });
});
