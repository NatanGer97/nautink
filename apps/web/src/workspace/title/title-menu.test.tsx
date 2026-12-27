import { addVersion } from '@nautink/storage/versions';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { chooseFromTitle, openTitleMenu } from '../../../tests/title-menu.ts';
import { App } from '../../app.tsx';
import { announceVersionsChanged, useVersionsStore } from '../../history/versions-store.ts';
import { useViewedVersionStore } from '../../history/viewed-version.ts';
import { useWorkspaceStore } from '../use-workspace.ts';

vi.mock('../../mermaid/render-thumbnail.ts', () => ({
  renderThumbnail: async (): Promise<unknown> =>
    Promise.resolve({ kind: 'error', message: 'Not drawn in tests' }),
}));

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const TITLE: RegExp = /^Flowchart · /;

async function renderApp(): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  // The app runs in strict mode, which mounts the history panel twice.
  render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  await screen.findByRole('group', { name: 'Diagram preview' });
  return user;
}

async function saveVersions(labels: readonly string[]): Promise<void> {
  const db = useWorkspaceStore.getState().requireDb();
  const diagramId: string = useWorkspaceStore.getState().activeId ?? '';
  for (const label of labels) {
    await addVersion(db, { diagramId, code: `flowchart TD\n  ${label}`, kind: 'manual', label });
  }
  act(() => {
    announceVersionsChanged(diagramId);
  });
  await waitFor(() => {
    expect(useVersionsStore.getState().versions).toHaveLength(labels.length);
  });
}

describe('TitleMenu', () => {
  it('should rename the diagram in place', async () => {
    const user = await renderApp();
    await chooseFromTitle(user, { title: TITLE, item: 'Rename' });
    const input = await screen.findByRole('textbox', { name: 'Diagram title' });
    await waitFor(() => {
      expect(document.activeElement).toBe(input);
    });
    await user.keyboard('Orders{Enter}');
    const banner = screen.getByRole('banner');
    expect(within(banner).getByRole('button', { name: 'Orders' })).toBeTruthy();
  });

  it('should list the last three versions, newest first', async () => {
    const user = await renderApp();
    await saveVersions(['one', 'two', 'three', 'four']);
    const menu = await openTitleMenu(user, TITLE);
    const history = within(menu).getByRole('group', { name: 'History' });
    const items = within(history).getAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringMatching(/^four/),
      expect.stringMatching(/^three/),
      expect.stringMatching(/^two/),
      'All versions',
      expect.stringMatching(/^Save version/),
    ]);
  });

  it('should show a picked version read-only, beside the history', async () => {
    const user = await renderApp();
    await saveVersions(['draft']);
    await chooseFromTitle(user, { title: TITLE, item: /^draft/ });
    expect(await screen.findByRole('complementary', { name: 'History' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Viewed version' }).textContent).toContain('draft');
  });

  it('should return to the current code when the history closes', async () => {
    const user = await renderApp();
    await saveVersions(['draft']);
    await chooseFromTitle(user, { title: TITLE, item: /^draft/ });
    await user.click(await screen.findByRole('button', { name: 'Back to agent' }));
    await waitFor(() => {
      expect(useViewedVersionStore.getState().version).toBeNull();
    });
  });

  it('should open the whole history and the save dialog', async () => {
    const user = await renderApp();
    await chooseFromTitle(user, { title: TITLE, item: 'All versions' });
    expect(await screen.findByRole('complementary', { name: 'History' })).toBeTruthy();
    await chooseFromTitle(user, { title: TITLE, item: /^Save version/ });
    expect(await screen.findByRole('dialog', { name: 'Save version' })).toBeTruthy();
  });

  it('should duplicate and delete the diagram', async () => {
    const user = await renderApp();
    await chooseFromTitle(user, { title: TITLE, item: 'Duplicate' });
    await waitFor(() => {
      expect(useWorkspaceStore.getState().diagrams).toHaveLength(2);
    });
    await chooseFromTitle(user, { title: / copy$/, item: 'Delete' });
    await waitFor(() => {
      expect(useWorkspaceStore.getState().diagrams).toHaveLength(1);
    });
  });
});
