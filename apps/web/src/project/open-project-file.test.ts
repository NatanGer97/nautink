import { describe, expect, it } from 'vitest';

import { NoDiagramInFileError, openProjectFile } from './open-project-file.ts';
import { loadedWorkspace } from '../../tests/workspace-fixtures.ts';
import { selectActiveDiagram } from '../workspace/use-workspace.ts';

import type { ProjectFileContent } from '@nautink/contracts/project-files';

const TWO_BLOCKS: string = '```mermaid\npie\n```\n\n```mermaid\nflowchart\n```\n';

function reader(text: string | null): (path: string) => Promise<ProjectFileContent | null> {
  return async (path) => Promise.resolve(text === null ? null : { path, text, hash: 'h' });
}

describe('openProjectFile', () => {
  it('opens one diagram per block, linked to the file, and selects the first', async () => {
    const workspace = await loadedWorkspace();
    await openProjectFile(workspace.store, 'docs/a.md', reader(TWO_BLOCKS));
    const state = workspace.store.getState();
    const linked = state.diagrams.filter((diagram) => diagram.file?.path === 'docs/a.md');
    expect(linked.map((diagram) => diagram.code).sort()).toEqual(['flowchart', 'pie']);
    expect(selectActiveDiagram(state)?.code).toBe('pie');
  });

  it('reuses diagrams already open from the same file', async () => {
    const workspace = await loadedWorkspace();
    await openProjectFile(workspace.store, 'docs/a.md', reader(TWO_BLOCKS));
    const count: number = workspace.store.getState().diagrams.length;
    await openProjectFile(workspace.store, 'docs/a.md', reader(TWO_BLOCKS));
    expect(workspace.store.getState().diagrams).toHaveLength(count);
  });

  it('throws for a missing file and for a file without Mermaid', async () => {
    const workspace = await loadedWorkspace();
    await expect(openProjectFile(workspace.store, 'gone.md', reader(null))).rejects.toThrow(
      'File not found: gone.md',
    );
    await expect(openProjectFile(workspace.store, 'a.md', reader('# Hi\n'))).rejects.toThrow(
      NoDiagramInFileError,
    );
  });
});
