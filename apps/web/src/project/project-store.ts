import { create } from 'zustand';

import { fetchProjectFolder, listProjectFiles, saveProjectFolder } from './project-client.ts';

import type { ProjectFileEntry } from '@nautink/contracts/project-files';
import type { StoreApi, UseBoundStore } from 'zustand';

/** Where reading the folder setting from the server stands. */
export type ProjectLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface ProjectState {
  /** The project folder (ADR-004); `null` while diagrams live in the browser only. */
  folder: string | null;
  status: ProjectLoadStatus;
  files: readonly ProjectFileEntry[];
  /** Why listing the files failed, shown in the diagrams panel. */
  filesError: string | null;
  isSaving: boolean;
  saveError: string | null;
  load: () => Promise<void>;
  /** Saves a folder, or `null` to clear it. Resolves true when the server accepted it. */
  save: (path: string | null) => Promise<boolean>;
  /** Lists the folder's files again. */
  refreshFiles: () => Promise<void>;
  /** The server says the folder changed (another tab, or the agent). */
  folderChanged: (folder: string | null) => void;
  clearSaveError: () => void;
}

type SetProject = StoreApi<ProjectState>['setState'];

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function refresh(set: SetProject, get: () => ProjectState): Promise<void> {
  if (get().folder === null) {
    set({ files: [], filesError: null });
    return;
  }
  try {
    set({ files: (await listProjectFiles()).files, filesError: null });
  } catch (err) {
    set({ filesError: errorText(err) });
  }
}

function loadAction(set: SetProject, get: () => ProjectState): ProjectState['load'] {
  return async (): Promise<void> => {
    set({ status: 'loading' });
    try {
      set({ folder: await fetchProjectFolder(), status: 'ready' });
    } catch {
      set({ status: 'error' });
      return;
    }
    await refresh(set, get);
  };
}

function saveAction(set: SetProject, get: () => ProjectState): ProjectState['save'] {
  return async (path: string | null): Promise<boolean> => {
    set({ isSaving: true, saveError: null });
    try {
      set({ folder: await saveProjectFolder(path), status: 'ready', isSaving: false });
    } catch (err) {
      set({ isSaving: false, saveError: errorText(err) });
      return false;
    }
    await refresh(set, get);
    return true;
  };
}

const INITIAL_PROJECT: Pick<
  ProjectState,
  'folder' | 'status' | 'files' | 'filesError' | 'isSaving' | 'saveError'
> = {
  folder: null,
  status: 'idle',
  files: [],
  filesError: null,
  isSaving: false,
  saveError: null,
};

/** The project folder setting and its files. The server owns the setting; this mirrors it. */
export const useProjectStore: UseBoundStore<StoreApi<ProjectState>> = create<ProjectState>()(
  (set, get) => ({
    ...INITIAL_PROJECT,
    load: loadAction(set, get),
    save: saveAction(set, get),
    refreshFiles: async (): Promise<void> => refresh(set, get),
    folderChanged: (folder: string | null): void => {
      if (folder !== get().folder) {
        set({ folder });
        void refresh(set, get);
      }
    },
    clearSaveError: (): void => {
      set({ saveError: null });
    },
  }),
);

/** Back to "not loaded". For tests. */
export function resetProjectState(): void {
  useProjectStore.setState(INITIAL_PROJECT);
}
