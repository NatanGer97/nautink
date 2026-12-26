import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { WATCH_SETTLE_MS, watchFolder } from './folder-watch.ts';
import { ProjectFolder } from './project-folder.ts';
import { makeTempDir } from '../../tests/test-server.ts';

import type { FolderEvent } from '@nautink/contracts/project-files';

const folders: ProjectFolder[] = [];

afterEach(() => {
  folders.splice(0).forEach((folder) => {
    folder.close();
  });
});

function track(folder: ProjectFolder): ProjectFolder {
  folders.push(folder);
  return folder;
}

async function waitForEvents(events: FolderEvent[], count: number): Promise<void> {
  await vi.waitFor(
    () => {
      expect(events.length).toBeGreaterThanOrEqual(count);
    },
    { timeout: 3000, interval: 20 },
  );
}

describe('ProjectFolder', () => {
  it('tells listeners when the folder is set and cleared', () => {
    const folder = track(new ProjectFolder());
    const events: FolderEvent[] = [];
    folder.subscribe((event) => events.push(event));
    folder.set(null);
    expect(folder.get()).toBeNull();
    expect(events).toEqual([{ type: 'folder', folder: null }]);
  });

  it('reports a changed .md file while someone listens', async () => {
    const root = await makeTempDir('watch');
    const folder = track(new ProjectFolder());
    folder.set(root);
    const events: FolderEvent[] = [];
    folder.subscribe((event) => events.push(event));
    await writeFile(path.join(root, 'a.md'), 'x');
    await waitForEvents(events, 1);
    expect(events).toContainEqual({ type: 'change', path: 'a.md' });
  });

  it('restarts the watch on a new folder, and stops it when the last listener leaves', async () => {
    const first = await makeTempDir('watch-a');
    const second = await makeTempDir('watch-b');
    const folder = track(new ProjectFolder());
    const events: FolderEvent[] = [];
    const unsubscribe = folder.subscribe((event) => events.push(event));
    folder.set(first);
    folder.set(second);
    await writeFile(path.join(second, 'b.mmd'), 'x');
    await waitForEvents(events, 3);
    expect(events).toContainEqual({ type: 'change', path: 'b.mmd' });
    unsubscribe();
    unsubscribe();
    expect(folder.get()).toBe(second);
  });
});

describe('watchFolder', () => {
  it('ignores other files, hidden folders and node_modules, and gathers repeats', async () => {
    const root = await makeTempDir('watch-filter');
    await mkdir(path.join(root, '.git'));
    await mkdir(path.join(root, 'node_modules'));
    await mkdir(path.join(root, 'docs'));
    const changes: string[] = [];
    const watch = watchFolder(root, (changed) => changes.push(changed));
    await writeFile(path.join(root, 'image.png'), 'x');
    await writeFile(path.join(root, '.git', 'x.md'), 'x');
    await writeFile(path.join(root, 'node_modules', 'x.md'), 'x');
    await writeFile(path.join(root, 'docs', 'y.md'), 'one');
    await writeFile(path.join(root, 'docs', 'y.md'), 'two');
    await vi.waitFor(() => {
      expect(changes).toContain('docs/y.md');
    });
    await new Promise((resolve) => setTimeout(resolve, WATCH_SETTLE_MS * 2));
    expect(changes).toEqual(['docs/y.md']);
    watch.close();
  });
});
