import { fileDiagramDrafts, findLinkedDiagram } from './file-diagrams.ts';
import { readProjectFile } from './project-client.ts';

import type { FileDiagramDraft } from './file-diagrams.ts';
import type { WorkspaceState, WorkspaceStore } from '../workspace/store/workspace-state.ts';
import type { ProjectFileContent } from '@nautink/contracts/project-files';
import type { Diagram } from '@nautink/storage/records';

/** Thrown for a file that has no diagram in it, such as a `.md` file with no Mermaid block. */
export class NoDiagramInFileError extends Error {
  override name: string = 'NoDiagramInFileError';
}

function newDrafts(state: WorkspaceState, drafts: readonly FileDiagramDraft[]): FileDiagramDraft[] {
  return drafts.filter(
    (draft) => findLinkedDiagram(state.diagrams, draft.file.path, draft.file.block) === undefined,
  );
}

async function readDrafts(
  path: string,
  read: (path: string) => Promise<ProjectFileContent | null>,
): Promise<[FileDiagramDraft, ...FileDiagramDraft[]]> {
  const content: ProjectFileContent | null = await read(path);
  if (content === null) {
    throw new NoDiagramInFileError(`File not found: ${path}`);
  }
  const [first, ...rest]: FileDiagramDraft[] = fileDiagramDrafts(content);
  if (first === undefined) {
    throw new NoDiagramInFileError(`${path} has no Mermaid diagram.`);
  }
  return [first, ...rest];
}

function selectFirst(workspace: WorkspaceStore, first: FileDiagramDraft): void {
  const opened: Diagram | undefined = findLinkedDiagram(
    workspace.getState().diagrams,
    first.file.path,
    first.file.block,
  );
  if (opened !== undefined) {
    workspace.getState().selectDiagram(opened.id);
  }
}

/**
 * Opens a project file's diagrams (ADR-004): one for a `.mmd` file, one per Mermaid block in a
 * `.md` file. A diagram already linked to the same file and block is reused, not duplicated. Opens
 * the file's first diagram.
 */
export async function openProjectFile(
  workspace: WorkspaceStore,
  path: string,
  read: (path: string) => Promise<ProjectFileContent | null> = async (file) =>
    readProjectFile(file),
): Promise<void> {
  const [first, ...rest] = await readDrafts(path, read);
  const state: WorkspaceState = workspace.getState();
  await state.createDiagrams(
    newDrafts(state, [first, ...rest]).map((fields) => ({
      fields,
      step: { label: `Opened ${path}`, source: 'open' },
    })),
  );
  selectFirst(workspace, first);
}
