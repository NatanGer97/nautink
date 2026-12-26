import { describe, expect, it, vi } from 'vitest';

import { useConflictStore } from './conflict-store.ts';
import { fileDiagramDrafts } from './file-diagrams.ts';
import { ProjectSync } from './project-sync.ts';
import { loadedWorkspace } from '../../tests/workspace-fixtures.ts';

import type { ProjectFileApi } from './project-sync.ts';
import type { TestWorkspace } from '../../tests/workspace-fixtures.ts';
import type { ProjectFileContent, WriteProjectFileRequest } from '@nautink/contracts/project-files';
import type { Diagram } from '@nautink/storage/records';

const PLAN: string = '# Plan\n\n```mermaid\nflowchart LR\n  a --> b\n```\n\nEnd\n';

function hashOf(text: string): string {
  return `h:${text}`;
}

/** An in-memory project folder. */
class FakeFiles implements ProjectFileApi {
  readonly texts: Map<string, string> = new Map<string, string>();
  readonly writes: WriteProjectFileRequest[] = [];

  read = async (path: string): Promise<ProjectFileContent | null> => {
    const text: string | undefined = this.texts.get(path);
    return Promise.resolve(text === undefined ? null : { path, text, hash: hashOf(text) });
  };

  write = async (
    request: WriteProjectFileRequest,
  ): Promise<
    { kind: 'written'; hash: string } | { kind: 'conflict'; currentHash: string | null }
  > => {
    this.writes.push(request);
    const current: string | undefined = this.texts.get(request.path);
    const currentHash: string | null = current === undefined ? null : hashOf(current);
    if (currentHash !== request.baseHash) {
      return Promise.resolve({ kind: 'conflict', currentHash });
    }
    this.texts.set(request.path, request.text);
    return Promise.resolve({ kind: 'written', hash: hashOf(request.text) });
  };
}

interface Setup {
  workspace: TestWorkspace;
  files: FakeFiles;
  sync: ProjectSync;
  onError: ReturnType<typeof vi.fn<(message: string) => void>>;
  onReloaded: ReturnType<typeof vi.fn<(path: string) => void>>;
  diagram: () => Diagram;
}

async function setup(path: string = 'docs/plan.md', text: string = PLAN): Promise<Setup> {
  const workspace: TestWorkspace = await loadedWorkspace();
  const files: FakeFiles = new FakeFiles();
  files.texts.set(path, text);
  const content: ProjectFileContent = { path, text, hash: hashOf(text) };
  const [created] = await workspace.store.getState().createDiagrams(
    fileDiagramDrafts(content).map((fields) => ({
      fields,
      step: { label: 'Opened', source: 'open' as const },
    })),
  );
  const id: string = created?.id ?? '';
  const onError = vi.fn<(message: string) => void>();
  const onReloaded = vi.fn<(path: string) => void>();
  const sync: ProjectSync = new ProjectSync({
    workspace: workspace.store,
    files,
    delayMs: 1,
    onError,
    onReloaded,
  });
  const diagram = (): Diagram => {
    const found: Diagram | undefined = workspace.store
      .getState()
      .diagrams.find((item) => item.id === id);
    if (found === undefined) {
      throw new Error('The linked diagram is gone.');
    }
    return found;
  };
  return { workspace, files, sync, onError, onReloaded, diagram };
}

function edit(context: Setup, code: string): void {
  context.workspace.store
    .getState()
    .applyEdit(code, { label: 'Edit', source: 'code', diagramId: context.diagram().id });
}

describe('ProjectSync write-back', () => {
  it('writes a changed diagram into its block after a pause, keeping the rest', async () => {
    const context: Setup = await setup();
    context.sync.start();
    edit(context, 'flowchart LR\n  a --> c');
    await vi.waitFor(() => {
      expect(context.files.texts.get('docs/plan.md')).toBe(PLAN.replace('a --> b', 'a --> c'));
    });
    await vi.waitFor(() => {
      expect(context.diagram().file?.code).toBe('flowchart LR\n  a --> c');
    });
    expect(context.diagram().file?.hash).toBe(hashOf(PLAN.replace('a --> b', 'a --> c')));
    context.sync.stop();
  });

  it('ignores its own write when the folder reports it back', async () => {
    const context: Setup = await setup();
    context.sync.start();
    edit(context, 'flowchart LR\n  a --> c');
    await context.sync.flush();
    const before: Diagram = context.diagram();
    await context.sync.fileChanged('docs/plan.md');
    expect(context.diagram()).toBe(before);
    expect(context.onReloaded).not.toHaveBeenCalled();
    context.sync.stop();
  });

  it('writes a whole .mmd file', async () => {
    const context: Setup = await setup('flows/a.mmd', 'pie\n');
    context.sync.start();
    edit(context, 'pie title New\n');
    await context.sync.flush();
    expect(context.files.texts.get('flows/a.mmd')).toBe('pie title New\n');
    context.sync.stop();
  });

  it('drops pending writes on stop', async () => {
    const context: Setup = await setup();
    context.sync.start();
    edit(context, 'flowchart LR\n  a --> c');
    context.sync.stop();
    await context.sync.flush();
    expect(context.files.writes).toEqual([]);
  });

  it('reports a failed write and carries on', async () => {
    const context: Setup = await setup();
    context.files.read = async (): Promise<ProjectFileContent | null> =>
      Promise.reject(new Error('Server down'));
    context.sync.start();
    edit(context, 'flowchart LR\n  a --> c');
    await context.sync.flush();
    expect(context.onError).toHaveBeenCalledWith('Server down');
    context.sync.stop();
  });

  it('turns a write the server refuses into a conflict', async () => {
    const context: Setup = await setup();
    const write: ProjectFileApi['write'] = context.files.write;
    context.files.write = async (request): ReturnType<ProjectFileApi['write']> => {
      context.files.texts.set('docs/plan.md', 'changed meanwhile');
      return write(request);
    };
    context.sync.start();
    edit(context, 'flowchart LR\n  a --> c');
    await context.sync.flush();
    expect(useConflictStore.getState().conflicts).toEqual([
      { diagramId: context.diagram().id, path: 'docs/plan.md', kind: 'changed' },
    ]);
    context.sync.stop();
  });
});

describe('ProjectSync read-in', () => {
  it('takes a file changed outside Nautink as a new version of the diagram', async () => {
    const context: Setup = await setup();
    context.files.texts.set('docs/plan.md', PLAN.replace('a --> b', 'a --> z'));
    await context.sync.fileChanged('docs/plan.md');
    expect(context.diagram().code).toBe('flowchart LR\n  a --> z');
    expect(context.diagram().file?.code).toBe('flowchart LR\n  a --> z');
    expect(context.onReloaded).toHaveBeenCalledExactlyOnceWith('docs/plan.md');
  });

  it('only updates the hash when the block itself did not change', async () => {
    const context: Setup = await setup();
    const text: string = `${PLAN}More notes\n`;
    context.files.texts.set('docs/plan.md', text);
    await context.sync.fileChanged('docs/plan.md');
    expect(context.diagram().file?.hash).toBe(hashOf(text));
    expect(context.diagram().code).toBe('flowchart LR\n  a --> b');
    expect(context.onReloaded).not.toHaveBeenCalled();
  });

  it('asks when both sides changed, and keeps the diagram when told to', async () => {
    const context: Setup = await setup();
    edit(context, 'flowchart LR\n  a --> mine');
    context.files.texts.set('docs/plan.md', PLAN.replace('a --> b', 'a --> theirs'));
    await context.sync.fileChanged('docs/plan.md');
    expect(useConflictStore.getState().has(context.diagram().id)).toBe(true);
    expect(context.onReloaded).not.toHaveBeenCalled();
    await context.sync.keepDiagram(context.diagram().id);
    expect(useConflictStore.getState().conflicts).toEqual([]);
    expect(context.files.texts.get('docs/plan.md')).toContain('a --> mine');
  });

  it('takes the file when told to', async () => {
    const context: Setup = await setup();
    edit(context, 'flowchart LR\n  a --> mine');
    context.files.texts.set('docs/plan.md', PLAN.replace('a --> b', 'a --> theirs'));
    await context.sync.fileChanged('docs/plan.md');
    await context.sync.useFile(context.diagram().id);
    expect(context.diagram().code).toBe('flowchart LR\n  a --> theirs');
    expect(useConflictStore.getState().conflicts).toEqual([]);
  });
});

describe('ProjectSync deleted files', () => {
  it('asks, and writes a deleted Markdown file back as one block', async () => {
    const context: Setup = await setup();
    context.files.texts.delete('docs/plan.md');
    await context.sync.fileChanged('docs/plan.md');
    expect(useConflictStore.getState().conflicts[0]?.kind).toBe('deleted');
    await context.sync.keepDiagram(context.diagram().id);
    expect(context.files.texts.get('docs/plan.md')).toBe(
      '```mermaid\nflowchart LR\n  a --> b\n```\n',
    );
    expect(context.diagram().file?.block).toBe(0);
  });

  it('appends a block that was removed from its file', async () => {
    const context: Setup = await setup();
    context.files.texts.set('docs/plan.md', '# Plan\n');
    await context.sync.fileChanged('docs/plan.md');
    expect(useConflictStore.getState().conflicts[0]?.kind).toBe('deleted');
    await context.sync.keepDiagram(context.diagram().id);
    expect(context.files.texts.get('docs/plan.md')).toBe(
      '# Plan\n\n```mermaid\nflowchart LR\n  a --> b\n```\n',
    );
  });

  it('writes a deleted .mmd file back whole', async () => {
    const context: Setup = await setup('a.mmd', 'pie\n');
    context.files.texts.delete('a.mmd');
    await context.sync.keepDiagram(context.diagram().id);
    expect(context.files.texts.get('a.mmd')).toBe('pie\n');
  });

  it('unlinks the diagram when told to keep it in the browser only', async () => {
    const context: Setup = await setup();
    context.files.texts.delete('docs/plan.md');
    await context.sync.useFile(context.diagram().id);
    expect(context.diagram().file).toBeUndefined();
  });

  it('does nothing for a diagram that is not linked', async () => {
    const context: Setup = await setup();
    const plain: string =
      context.workspace.store.getState().diagrams.find((diagram) => diagram.file === undefined)
        ?.id ?? '';
    await context.sync.keepDiagram(plain);
    await context.sync.useFile(plain);
    expect(context.files.writes).toEqual([]);
  });
});
