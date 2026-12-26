import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { showFirstRun } from '../../tests/history-fixtures.ts';
import { setMediaQuery } from '../../tests/media.ts';
import { chooseFromNew } from '../../tests/new-menu.ts';
import { App } from '../app.tsx';
import { defaultChatDeps } from '../chat/chat-deps.ts';
import { pickFiles } from '../lib/pick-files.ts';
import { NARROW_QUERY } from '../lib/use-media-query.ts';
import { nextProposalId, useReviewStore } from '../review/review-store.ts';
import { useUiStore } from '../state/ui-store.ts';
import { useWorkspaceStore } from '../workspace/use-workspace.ts';

import type { Proposal } from '../review/review-store.ts';

vi.mock('../lib/pick-files.ts', () => ({ pickFiles: vi.fn() }));

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(pickFiles).mockReset();
});

async function renderApp(): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByRole('option');
  return user;
}

function sidebar(): HTMLElement {
  return screen.getByRole('navigation', { name: 'Main' });
}

function waitingProposal(diagramId: string): Proposal {
  return {
    id: nextProposalId(),
    diagramId,
    before: 'flowchart TD',
    after: 'flowchart TD\n  A',
    prompt: 'Add A',
    agent: 'claude',
    label: 'Claude: Add A',
    isValid: true,
    replyIndexes: [1],
    review: null,
    deps: defaultChatDeps(),
  };
}

async function runCommand(user: ReturnType<typeof userEvent.setup>, text: string): Promise<void> {
  await user.keyboard('{Control>}k{/Control}');
  const palette = await screen.findByRole('dialog', { name: 'Command palette' });
  await user.type(within(palette).getByRole('combobox'), text);
  await user.keyboard('{Enter}');
}

describe('Sidebar', () => {
  it('should show New, search, the diagrams and Settings with visible labels', async () => {
    await renderApp();
    expect(within(sidebar()).getByText('New')).toBeTruthy();
    expect(within(sidebar()).getByText('Settings')).toBeTruthy();
    expect(within(sidebar()).getByRole('heading', { name: 'Diagrams' })).toBeTruthy();
    expect(within(sidebar()).getByRole('searchbox', { name: 'Search diagrams' })).toBeTruthy();
    expect(within(sidebar()).getAllByRole('option')).toHaveLength(1);
  });

  it('should create a blank diagram from New', async () => {
    const user = await renderApp();
    await chooseFromNew(user, 'Blank diagram');
    await waitFor(() => {
      expect(within(sidebar()).getAllByRole('option')).toHaveLength(2);
    });
  });

  it('should open the template gallery and the file picker from New', async () => {
    vi.mocked(pickFiles).mockResolvedValue([]);
    const user = await renderApp();
    await chooseFromNew(user, 'From a template…');
    expect(useUiStore.getState().isTemplatesOpen).toBe(true);
    await user.keyboard('{Escape}');
    await chooseFromNew(user, 'Import a file…');
    expect(pickFiles).toHaveBeenCalledTimes(1);
  });

  it('should collapse to named icon buttons and move focus to the expand button', async () => {
    const user = await renderApp();
    await user.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(useUiStore.getState().isSidebarOpen).toBe(false);
    expect(within(sidebar()).queryByRole('listbox')).toBeNull();
    expect(within(sidebar()).getByRole('button', { name: 'New' })).toBeTruthy();
    expect(within(sidebar()).getByRole('button', { name: 'Diagrams' })).toBeTruthy();
    expect(within(sidebar()).getByRole('button', { name: 'Settings' })).toBeTruthy();
    const expand = screen.getByRole('button', { name: 'Expand sidebar' });
    expect(document.activeElement).toBe(expand);
    await user.click(expand);
    expect(within(sidebar()).getByRole('listbox', { name: 'Diagrams' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Collapse sidebar' }));
  });

  it('should open and focus search from ⌘K when it is collapsed', async () => {
    useUiStore.getState().setSidebarOpen(false);
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('group', { name: 'Diagram preview' });
    await runCommand(user, 'search diagrams');
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('searchbox'));
    });
    expect(useUiStore.getState().isSidebarOpen).toBe(true);
  });

  it('should mark a diagram whose proposal waits for review', async () => {
    await renderApp();
    const diagramId: string = useWorkspaceStore.getState().activeId ?? '';
    useReviewStore.getState().openProposal(waitingProposal(diagramId));
    expect(
      await within(sidebar()).findByRole('option', { name: /, change waiting for review$/ }),
    ).toBeTruthy();
  });
});

describe('Sidebar on the first-run screen', () => {
  it('should be empty, and New should lead to the one blank diagram', async () => {
    showFirstRun();
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('main', { name: 'Get started' });
    expect(within(sidebar()).getByText('No diagrams yet')).toBeTruthy();
    await chooseFromNew(user, 'Blank diagram');
    expect(await screen.findByRole('main', { name: 'Canvas' })).toBeTruthy();
    expect(useWorkspaceStore.getState().diagrams).toHaveLength(1);
  });
});

describe('Sidebar on a narrow window', () => {
  it('should start collapsed and open as a sheet, leaving the saved choice alone', async () => {
    setMediaQuery(NARROW_QUERY, true);
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('group', { name: 'Diagram preview' });
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Expand sidebar' }));
    const sheet = await screen.findByRole('dialog', { name: 'Sidebar' });
    expect(within(sheet).getByRole('listbox', { name: 'Diagrams' })).toBeTruthy();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Sidebar' })).toBeNull();
    });
    expect(useUiStore.getState().isSidebarOpen).toBe(true);
  });
});
