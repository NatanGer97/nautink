import { followFolderEvents } from './project-client.ts';
import { useProjectStore } from './project-store.ts';
import { ProjectSync } from './project-sync.ts';
import { showError, showNotice } from '../lib/notices.ts';
import { resetPlanState, usePlanStore } from '../plan/plan-store.ts';
import { useWorkspaceStore } from '../workspace/use-workspace.ts';

import type { FolderEvent } from '@nautink/contracts/project-files';

// Loaded only once a project folder is chosen, so browser-only use does not pay for it (PRD §9).

/** The notice shown when an open diagram took a newer version of its file from disk. */
export function reloadedText(path: string): string {
  const name: string = path.split('/').at(-1) ?? path;
  return `${name} was updated on disk. Showing the new version.`;
}

/** The one sync between open diagrams and their project files. */
export const projectSync: ProjectSync = new ProjectSync({
  workspace: useWorkspaceStore,
  onError: (message: string): void => {
    showError(`Could not sync a project file. ${message}`);
  },
  onReloaded: (path: string): void => {
    showNotice(reloadedText(path));
  },
});

/** Applies one folder event: a changed file is read in, a new folder is mirrored. */
export function handleFolderEvent(event: FolderEvent, sync: ProjectSync = projectSync): void {
  if (event.type === 'folder') {
    useProjectStore.getState().folderChanged(event.folder);
    resetPlanState();
    return;
  }
  void sync.fileChanged(event.path);
  void useProjectStore.getState().refreshFiles();
  void usePlanStore.getState().fileChanged(event.path);
}

async function followEvents(signal: AbortSignal): Promise<void> {
  try {
    await followFolderEvents(signal, (event: FolderEvent) => {
      handleFolderEvent(event);
    });
  } catch (err) {
    const message: string = err instanceof Error ? err.message : String(err);
    showError(`Stopped watching the project folder. ${message}`);
  }
}

/** Keeps diagrams and files in step until `signal` aborts, then writes what is pending. */
export function runProjectSync(signal: AbortSignal): void {
  if (signal.aborted) {
    return;
  }
  projectSync.start();
  signal.addEventListener(
    'abort',
    () => {
      void projectSync.flush();
      projectSync.stop();
    },
    { once: true },
  );
  void followEvents(signal);
}
