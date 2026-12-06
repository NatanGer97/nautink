import { FileText } from 'lucide-react';

import { fileBaseName } from './file-diagrams.ts';
import { openProjectFile } from './open-project-file.ts';
import { useProjectStore } from './project-store.ts';
import { showError } from '../lib/notices.ts';
import { PlanList } from '../plan/plan-list.tsx';
import { useWorkspaceStore } from '../workspace/use-workspace.ts';

import type { ProjectFileEntry } from '@nautink/contracts/project-files';
import type { ReactElement } from 'react';

function folderName(folder: string): string {
  return (
    folder
      .split('/')
      .filter((part) => part !== '')
      .at(-1) ?? folder
  );
}

/** Opens a file's diagrams, and says why when it cannot. */
export async function openFileFromPanel(path: string): Promise<void> {
  try {
    await openProjectFile(useWorkspaceStore, path);
  } catch (err) {
    showError(err instanceof Error ? err.message : String(err));
  }
}

function FileButton({ file }: { file: ProjectFileEntry }): ReactElement {
  return (
    <li>
      <button
        type="button"
        title={file.path}
        className="flex w-full items-center gap-2 rounded-track px-2 py-1 text-left hover:bg-muted/60"
        onClick={() => void openFileFromPanel(file.path)}
      >
        <FileText aria-hidden="true" className="size-3.5 shrink-0 text-faint" />
        <span className="truncate">{fileBaseName(file.path)}</span>
        <span className="ml-auto min-w-0 truncate font-mono text-2xs text-faint">{file.path}</span>
      </button>
    </li>
  );
}

function FilesBody(): ReactElement {
  const files: readonly ProjectFileEntry[] = useProjectStore((state) => state.files);
  const filesError: string | null = useProjectStore((state) => state.filesError);
  if (filesError !== null) {
    return <p className="px-2 text-xs text-destructive">{filesError}</p>;
  }
  if (files.length === 0) {
    return <p className="px-2 text-xs text-faint">No .md or .mmd files in this folder yet.</p>;
  }
  return (
    <ul aria-label="Project files" className="flex max-h-40 flex-col overflow-y-auto text-xs">
      {files.map((file) => (
        <FileButton key={file.path} file={file} />
      ))}
    </ul>
  );
}

/** The project folder's `.md` and `.mmd` files (ADR-004); hidden while no folder is chosen. */
export function ProjectFilesSection(): ReactElement | null {
  const folder: string | null = useProjectStore((state) => state.folder);
  if (folder === null) {
    return null;
  }
  return (
    <section
      aria-label="Project folder"
      className="flex shrink-0 flex-col gap-1 border-b border-border-subtle px-3 pt-2 pb-2.5"
    >
      <span title={folder} className="truncate px-2 text-2xs text-faint uppercase">
        {folderName(folder)}
      </span>
      <PlanList folder={folder} />
      <FilesBody />
    </section>
  );
}
