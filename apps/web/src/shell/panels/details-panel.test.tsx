import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../../app.tsx';
import { requestSelection } from '../../edit/selection/canvas-selection.ts';
import { switchView } from '../../edit/view-commands.ts';
import { useUiStore } from '../../state/ui-store.ts';
import { selectActiveDiagram, useWorkspaceStore } from '../../workspace/use-workspace.ts';

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const CODE: string = 'flowchart TD\n  A[Start] --> B[Done]\n';

function currentCode(): string {
  return selectActiveDiagram(useWorkspaceStore.getState())?.code ?? '';
}

/** Focusing a tab opens it. A click does not work in jsdom: the resize handles, all at 0,0, take it. */
function openTab(name: string): void {
  act(() => {
    screen.getByRole('tab', { name }).focus();
  });
}

async function renderInEdit(): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByRole('group', { name: 'Diagram preview' });
  act(() => {
    useWorkspaceStore.getState().applyEdit(CODE, { label: 'Pasted code', source: 'code' });
    switchView(useWorkspaceStore.getState, 'edit');
  });
  await screen.findByTestId('flow-node-A');
  return user;
}

function select(ids: readonly string[]): void {
  act(() => {
    requestSelection(useWorkspaceStore.getState().activeId ?? '', ids);
  });
}

describe('DetailsPanel', () => {
  it('should show the diagram facts when nothing is selected', async () => {
    await renderInEdit();
    openTab('Details');
    const details = screen.getByRole('complementary', { name: 'Details' });
    const facts = within(details).getByRole('group', { name: 'Diagram' });
    expect(facts.textContent).toContain('TypeFlowchart');
    expect(facts.textContent).toContain('Lines2');
    expect(facts.textContent).toContain('Versions0');
    expect(facts.textContent).toContain('Render time');
  });

  it('should show the fields of a selected shape in the panel, not over the canvas', async () => {
    await renderInEdit();
    select(['A']);
    const details = await screen.findByRole('complementary', { name: 'Details' });
    const inspector = await within(details).findByRole('region', { name: 'Inspector' });
    expect(within(inspector).getByLabelText('Label')).toBeTruthy();
    const canvas = screen.getByRole('main', { name: 'Canvas' });
    expect(within(canvas).queryByRole('region', { name: 'Inspector' })).toBeNull();
    expect(within(details).queryByRole('group', { name: 'Diagram' })).toBeNull();
  });

  it('should keep focus in a field while it is edited', async () => {
    const user = await renderInEdit();
    select(['A']);
    const label = await screen.findByLabelText('Label');
    await user.clear(label);
    await user.type(label, 'Begin', { skipClick: true });
    expect(document.activeElement).toBe(label);
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(currentCode()).toContain('A[Begin]');
    });
  });

  it('should leave a closed panel closed when a shape is selected', async () => {
    const user = await renderInEdit();
    await user.click(screen.getByRole('button', { name: 'Close panel' }));
    select(['A']);
    expect(screen.queryByRole('complementary')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Agent panel' }));
    expect(screen.getByRole('complementary', { name: 'Details' })).toBeTruthy();
    expect(await screen.findByRole('region', { name: 'Inspector' })).toBeTruthy();
  });

  it('should stay on the agent tab when the selected shape only changes its label', async () => {
    await renderInEdit();
    select(['A']);
    await screen.findByRole('region', { name: 'Inspector' });
    openTab('Agent');
    act(() => {
      useWorkspaceStore
        .getState()
        .applyEdit(CODE.replace('Start', 'Begin'), { label: 'Typed in code', source: 'code' });
    });
    await waitFor(() => {
      expect(screen.getByTestId('flow-node-A').textContent).toContain('Begin');
    });
    expect(screen.getByRole('complementary', { name: 'Agent' })).toBeTruthy();
  });

  it('should keep the history open when a shape is selected', async () => {
    await renderInEdit();
    act(() => {
      useUiStore.getState().setRightPanel('history');
    });
    select(['A']);
    expect(screen.getByRole('complementary', { name: 'History' })).toBeTruthy();
  });

  it('should still delete the shape with the keyboard after a Details button is used', async () => {
    const user = await renderInEdit();
    select(['A']);
    const inspector = await screen.findByRole('region', { name: 'Inspector' });
    await user.click(within(inspector).getByRole('button', { name: 'Decision' }));
    await user.keyboard('{Delete}');
    await waitFor(() => {
      expect(currentCode()).not.toContain('Start');
    });
  });
});
