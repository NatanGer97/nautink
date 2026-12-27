import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../app.tsx';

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

function banner(): HTMLElement {
  return screen.getByRole('banner');
}

describe('TopBar', () => {
  it('should hold the title, the views, Code, then the actions, in that order', async () => {
    await renderApp();
    const controls = [
      within(banner()).getByRole('button', { name: /^Flowchart · / }),
      within(banner()).getByText('Saved'),
      within(banner()).getByRole('radio', { name: 'View' }),
      within(banner()).getByRole('radio', { name: 'Edit' }),
      within(banner()).getByRole('radio', { name: 'Split' }),
      within(banner()).getByRole('button', { name: 'Code' }),
      within(banner()).getByRole('button', { name: 'Undo' }),
      within(banner()).getByRole('button', { name: 'Redo' }),
      within(banner()).getByRole('button', { name: 'Search or run a command' }),
      within(banner()).getByRole('button', { name: 'Agent panel' }),
      within(banner()).getByRole('button', { name: 'Export' }),
    ];
    const sorted = [...controls].sort((a, b) => {
      const isBefore: boolean =
        (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
      return isBefore ? -1 : 1;
    });
    expect(controls).toEqual(sorted);
  });

  it('should leave the app name to the sidebar, open or collapsed', async () => {
    const user = await renderApp();
    const sidebar = screen.getByRole('navigation', { name: 'Main' });
    expect(within(banner()).queryByText('Nautink')).toBeNull();
    expect(within(sidebar).getByText('Nautink')).toBeTruthy();
    await user.click(within(sidebar).getByRole('button', { name: 'Collapse sidebar' }));
    const collapsed = screen.getByRole('navigation', { name: 'Main' });
    expect(within(collapsed).getByText('Nautink')).toBeTruthy();
  });

  it('should find the View command by its old name, preview', async () => {
    const user = await renderApp();
    await user.click(within(banner()).getByRole('button', { name: 'Search or run a command' }));
    const palette = await screen.findByRole('dialog', { name: 'Command palette' });
    await user.type(within(palette).getByRole('combobox'), 'preview');
    expect(within(palette).getByRole('option', { name: 'Switch to view' })).toBeTruthy();
  });
});
