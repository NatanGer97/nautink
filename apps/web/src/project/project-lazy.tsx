import { Suspense, lazy } from 'react';

import { useConflictStore } from './conflict-store.ts';
import { useProjectStore } from './project-store.ts';

import type { ComponentType, ReactElement } from 'react';

// The project folder UI loads on demand, so the first load stays small (PRD §9).

const LazyFileConflictDialog: ComponentType = lazy(async () => ({
  default: (await import('./file-conflict-dialog.tsx')).FileConflictDialog,
}));

const LazyProjectFilesSection: ComponentType = lazy(async () => ({
  default: (await import('./project-files-section.tsx')).ProjectFilesSection,
}));

const LazyProjectFolderSetting: ComponentType = lazy(async () => ({
  default: (await import('./project-folder-setting.tsx')).ProjectFolderSetting,
}));

/** The conflict dialog, loaded when a diagram and its file first disagree. */
export function ConflictDialogHost(): ReactElement | null {
  const hasConflict: boolean = useConflictStore((state) => state.conflicts.length > 0);
  return hasConflict ? (
    <Suspense fallback={null}>
      <LazyFileConflictDialog />
    </Suspense>
  ) : null;
}

/** The project files in the diagrams panel, loaded once a folder is chosen. */
export function ProjectFilesHost(): ReactElement | null {
  const hasFolder: boolean = useProjectStore((state) => state.folder !== null);
  return hasFolder ? (
    <Suspense fallback={null}>
      <LazyProjectFilesSection />
    </Suspense>
  ) : null;
}

/** The project folder setting, loaded with its own chunk when Settings opens. */
export function ProjectFolderField(): ReactElement {
  return (
    <Suspense fallback={null}>
      <LazyProjectFolderSetting />
    </Suspense>
  );
}
