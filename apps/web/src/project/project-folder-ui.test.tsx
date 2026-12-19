import { TooltipProvider } from '@nautink/ui/components/tooltip';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useConflictStore } from './conflict-store.ts';
import { conflictText, FileConflictDialog } from './file-conflict-dialog.tsx';
import { ProjectFolderSetting } from './project-folder-setting.tsx';
import { handleFolderEvent, reloadedText } from './project-runtime.ts';
import { useProjectStore } from './project-store.ts';
import { usePlanStore } from '../plan/plan-store.ts';
import { DiagramsPanel } from '../shell/panels/diagrams-panel.tsx';
import { selectActiveDiagram, useWorkspaceStore } from '../workspace/use-workspace.ts';

import type { ProjectSync } from './project-sync.ts';

const FILES: Record<string, string> = {
  'docs/plan.md': '# Plan\n\n```mermaid\nflowchart LR\n  a --> b\n```\n',
  'notes.md': '# No diagram\n',
};

let folder: string | null = null;

function json(body: unknown, status: number = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

function fileAnswer(url: string): Response {
  const path: string = new URL(url, 'http://x').searchParams.get('path') ?? '';
  const text: string | undefined = FILES[path];
  return text === undefined
    ? json({ error: 'File not found' }, 404)
    : json({ path, text, hash: 'h' });
}

function serve(input: string, init?: RequestInit): Response {
  if (input === '/api/folder' && init?.method === 'POST') {
    folder = (JSON.parse(init.body as string) as { path: string | null }).path;
  }
  if (input === '/api/folder') {
    return json({ folder });
  }
  if (input === '/api/plans') {
    return json({ folder: '/p', plans: [] });
  }
  if (input === '/api/files') {
    const files = Object.keys(FILES).map((path) => ({ path, size: 1, modifiedAt: 1 }));
    return json({ folder, files });
  }
  return fileAnswer(input);
}

beforeEach(() => {
  folder = null;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => Promise.resolve(serve(input, init))),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('project folder UI', () => {
  it('chooses a folder, lists its files and opens one as a linked diagram', async () => {
    await useWorkspaceStore.getState().load();
    await useProjectStore.getState().load();
    const user = userEvent.setup();
    render(
      <TooltipProvider>
        <ProjectFolderSetting />
        <DiagramsPanel />
      </TooltipProvider>,
    );
    expect(screen.queryByRole('region', { name: 'Project folder' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Choose project folder' }));
    await user.type(screen.getByRole('textbox', { name: 'Project folder path' }), '/work/app/');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const section = await screen.findByRole('region', { name: 'Project folder' });
    expect(within(section).getByText('app')).toBeTruthy();
    await user.click(within(section).getByRole('button', { name: /docs\/plan\.md/ }));
    await waitFor(() => {
      expect(selectActiveDiagram(useWorkspaceStore.getState())?.file?.path).toBe('docs/plan.md');
    });
    expect(screen.getByRole('option', { name: /in docs\/plan\.md/ })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Clear project folder' }));
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Project folder' })).toBeNull();
    });
  });

  it('says when a folder has no files, and when they cannot be listed', () => {
    useProjectStore.setState({ folder: '/p', files: [] });
    render(
      <TooltipProvider>
        <DiagramsPanel />
      </TooltipProvider>,
    );
    expect(screen.getByText('No .md or .mmd files in this folder yet.')).toBeTruthy();
    act(() => {
      useProjectStore.setState({ filesError: 'Folder is gone' });
    });
    expect(screen.getByText('Folder is gone')).toBeTruthy();
  });

  it('shows the setting’s error and an unreachable server', () => {
    useProjectStore.setState({ status: 'error', saveError: 'Folder not found: /x' });
    render(<ProjectFolderSetting />);
    expect(screen.getByRole('alert').textContent).toBe('Folder not found: /x');
    expect(
      screen.getByText('Could not read the project folder from the local server.'),
    ).toBeTruthy();
  });
});

describe('file conflict dialog', () => {
  it('words each kind of conflict', () => {
    expect(conflictText({ diagramId: 'd', path: 'a.md', kind: 'changed' }).keep).toBe('Keep mine');
    expect(conflictText({ diagramId: 'd', path: 'a.md', kind: 'deleted' }).use).toBe(
      'Keep in browser only',
    );
  });

  it('shows the first conflict and closes once the user picks a side', async () => {
    const user = userEvent.setup();
    useConflictStore.getState().add({ diagramId: 'd1', path: 'a.md', kind: 'changed' });
    useConflictStore.getState().add({ diagramId: 'd2', path: 'b.md', kind: 'deleted' });
    render(<FileConflictDialog />);
    expect(await screen.findByRole('alertdialog', { name: 'a.md changed on disk' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Keep mine' }));
    expect(await screen.findByRole('alertdialog', { name: 'b.md is gone' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Keep in browser only' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
  });
});

describe('reloadedText', () => {
  it('names the file that was reloaded from disk', () => {
    expect(reloadedText('docs/flows/checkout.mmd')).toBe(
      'checkout.mmd was updated on disk. Showing the new version.',
    );
  });
});

describe('handleFolderEvent', () => {
  it('re-reads the plans when a plan file changes', async () => {
    const sync = { fileChanged: vi.fn(async () => Promise.resolve()) } as unknown as ProjectSync;
    usePlanStore.setState({ listError: 'stale' });
    handleFolderEvent({ type: 'change', path: 'docs/plan/a/plan.md' }, sync);
    await waitFor(() => {
      expect(usePlanStore.getState().listError).toBeNull();
    });
  });

  it('reads changed files in and follows a new folder', () => {
    const fileChanged = vi.fn(async () => Promise.resolve());
    const sync = { fileChanged } as unknown as ProjectSync;
    handleFolderEvent({ type: 'change', path: 'a.md' }, sync);
    expect(fileChanged).toHaveBeenCalledWith('a.md');
    usePlanStore.setState({ openSlug: 'old', status: 'ready' });
    handleFolderEvent({ type: 'folder', folder: '/new' }, sync);
    expect(useProjectStore.getState().folder).toBe('/new');
    expect(usePlanStore.getState().openSlug).toBeNull();
  });
});
