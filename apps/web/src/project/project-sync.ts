import { useConflictStore } from './conflict-store.ts';
import {
  fileBaseName,
  hasUnwrittenChanges,
  isMermaidFile,
  linkedCode,
  textWithCode,
} from './file-diagrams.ts';
import { readProjectFile, writeProjectFile } from './project-client.ts';

import type { ConflictState, FileConflictKind } from './conflict-store.ts';
import type { WriteOutcome } from './project-client.ts';
import type { WorkspaceState, WorkspaceStore } from '../workspace/store/workspace-state.ts';
import type { ProjectFileContent, WriteProjectFileRequest } from '@nautink/contracts/project-files';
import type { Diagram, DiagramFileLink } from '@nautink/storage/records';
import type { StoreApi, UseBoundStore } from 'zustand';

type Timer = ReturnType<typeof setTimeout>;

/** How long after the last change a diagram is written to its file. */
export const FILE_WRITE_DELAY_MS: number = 600;

/** The file calls the sync makes; tests pass fakes. */
export interface ProjectFileApi {
  read: (path: string) => Promise<ProjectFileContent | null>;
  write: (request: WriteProjectFileRequest) => Promise<WriteOutcome>;
}

export interface ProjectSyncDeps {
  workspace: WorkspaceStore;
  conflicts?: UseBoundStore<StoreApi<ConflictState>>;
  files?: ProjectFileApi;
  delayMs?: number;
  onError?: (message: string) => void;
  /** A diagram took a new version of its file from disk, with no edits of its own to lose. */
  onReloaded?: (path: string) => void;
}

const DEFAULT_FILES: ProjectFileApi = {
  read: async (path) => readProjectFile(path),
  write: async (request) => writeProjectFile(request),
};

/** The file text a write starts from, and its hash; both `null` when the file is gone. */
interface WriteBase {
  text: string | null;
  baseHash: string | null;
}

/** A new `.md` file that holds one Mermaid block, for a deleted Markdown file written back. */
function markdownWithBlock(code: string): string {
  return `\`\`\`mermaid\n${code.replace(/\n$/, '')}\n\`\`\`\n`;
}

/**
 * Keeps diagrams opened from the project folder in step with their files (ADR-004): changes are
 * written back after a short pause, files changed on disk are read in, and when both sides changed
 * the diagram goes to the conflict store for the user to decide.
 */
export class ProjectSync {
  private readonly workspace: WorkspaceStore;
  private readonly conflicts: UseBoundStore<StoreApi<ConflictState>>;
  private readonly files: ProjectFileApi;
  private readonly delayMs: number;
  private readonly onError: (message: string) => void;
  private readonly onReloaded: (path: string) => void;
  private readonly timers: Map<string, Timer> = new Map<string, Timer>();
  private readonly busy: Set<string> = new Set<string>();
  private unsubscribe: (() => void) | null = null;

  constructor(deps: ProjectSyncDeps) {
    this.workspace = deps.workspace;
    this.conflicts = deps.conflicts ?? useConflictStore;
    this.files = deps.files ?? DEFAULT_FILES;
    this.delayMs = deps.delayMs ?? FILE_WRITE_DELAY_MS;
    this.onError = deps.onError ?? ((): void => undefined);
    this.onReloaded = deps.onReloaded ?? ((): void => undefined);
  }

  /** Starts watching the workspace for diagram changes to write. */
  start(): void {
    this.unsubscribe ??= this.workspace.subscribe((state: WorkspaceState) => {
      state.diagrams.filter(hasUnwrittenChanges).forEach((diagram) => {
        this.schedule(diagram.id);
      });
    });
  }

  /** Stops watching and drops pending writes. */
  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.timers.forEach((timer) => {
      clearTimeout(timer);
    });
    this.timers.clear();
  }

  /** Writes every pending change now. */
  async flush(): Promise<void> {
    const ids: string[] = [...this.timers.keys()];
    this.timers.forEach((timer) => {
      clearTimeout(timer);
    });
    this.timers.clear();
    await Promise.all(ids.map(async (id) => this.writeBack(id)));
  }

  /** A file changed on disk: reads it into each diagram linked to it. */
  async fileChanged(path: string): Promise<void> {
    const linked: Diagram[] = this.workspace
      .getState()
      .diagrams.filter((diagram) => diagram.file?.path === path);
    await Promise.all(linked.map(async (diagram) => this.readIn(diagram.id)));
  }

  /** Resolves a conflict by writing the diagram over the file. */
  async keepDiagram(diagramId: string): Promise<void> {
    const diagram: Diagram | undefined = this.find(diagramId);
    this.conflicts.getState().remove(diagramId);
    if (diagram?.file === undefined) {
      return;
    }
    const content: ProjectFileContent | null = await this.files.read(diagram.file.path);
    await this.overwrite(diagram, diagram.file, content);
  }

  /** Resolves a conflict by taking the file's version, or unlinking when the file is gone. */
  async useFile(diagramId: string): Promise<void> {
    const diagram: Diagram | undefined = this.find(diagramId);
    this.conflicts.getState().remove(diagramId);
    if (diagram?.file === undefined) {
      return;
    }
    const content: ProjectFileContent | null = await this.files.read(diagram.file.path);
    const code: string | null = content === null ? null : linkedCode(diagram.file, content.text);
    if (content === null || code === null) {
      this.workspace.getState().setFileLink(diagramId, undefined);
      return;
    }
    this.takeFileCode(diagram, { ...diagram.file, hash: content.hash }, code);
  }

  private find(id: string): Diagram | undefined {
    return this.workspace.getState().diagrams.find((diagram) => diagram.id === id);
  }

  private schedule(id: string): void {
    if (this.conflicts.getState().has(id)) {
      return;
    }
    clearTimeout(this.timers.get(id));
    this.timers.set(
      id,
      setTimeout(() => {
        this.timers.delete(id);
        void this.writeBack(id);
      }, this.delayMs),
    );
  }

  private async exclusive(id: string, task: () => Promise<void>): Promise<void> {
    if (this.busy.has(id)) {
      return;
    }
    this.busy.add(id);
    try {
      await task();
    } catch (err) {
      this.onError(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.delete(id);
    }
  }

  private conflict(diagram: Diagram, kind: FileConflictKind): void {
    const path: string = diagram.file?.path ?? '';
    this.conflicts.getState().add({ diagramId: diagram.id, path, kind });
  }

  private async writeBack(id: string): Promise<void> {
    await this.exclusive(id, async () => {
      const diagram: Diagram | undefined = this.find(id);
      if (diagram?.file === undefined || !hasUnwrittenChanges(diagram)) {
        return;
      }
      const content: ProjectFileContent | null = await this.files.read(diagram.file.path);
      if (content?.hash !== diagram.file.hash) {
        this.conflict(diagram, content === null ? 'deleted' : 'changed');
        return;
      }
      await this.write(diagram, diagram.file, { text: content.text, baseHash: content.hash });
    });
  }

  private async write(diagram: Diagram, link: DiagramFileLink, base: WriteBase): Promise<void> {
    const text: string = this.newText(diagram, link, base.text);
    const request: WriteProjectFileRequest = { path: link.path, text, baseHash: base.baseHash };
    const outcome: WriteOutcome = await this.files.write(request);
    if (outcome.kind === 'conflict') {
      this.conflict(diagram, outcome.currentHash === null ? 'deleted' : 'changed');
      return;
    }
    const block: number | null = base.text === null && link.block !== null ? 0 : link.block;
    this.workspace.getState().setFileLink(diagram.id, {
      ...link,
      block,
      hash: outcome.hash,
      code: diagram.code,
    });
  }

  private newText(diagram: Diagram, link: DiagramFileLink, text: string | null): string {
    if (text === null) {
      return isMermaidFile(link.path) ? diagram.code : markdownWithBlock(diagram.code);
    }
    if (link.block !== null && linkedCode(link, text) === null) {
      return `${text.replace(/\n?$/, '\n')}\n${markdownWithBlock(diagram.code)}`;
    }
    return textWithCode(link, text, diagram.code);
  }

  private async overwrite(
    diagram: Diagram,
    link: DiagramFileLink,
    content: ProjectFileContent | null,
  ): Promise<void> {
    await this.exclusive(diagram.id, async () => {
      const base: WriteBase = { text: content?.text ?? null, baseHash: content?.hash ?? null };
      await this.write(diagram, link, base);
    });
  }

  private async readIn(id: string): Promise<void> {
    await this.exclusive(id, async () => {
      const diagram: Diagram | undefined = this.find(id);
      if (diagram?.file === undefined) {
        return;
      }
      const content: ProjectFileContent | null = await this.files.read(diagram.file.path);
      if (content?.hash === diagram.file.hash) {
        return;
      }
      this.reconcile(diagram, diagram.file, content);
    });
  }

  private reconcile(
    diagram: Diagram,
    link: DiagramFileLink,
    content: ProjectFileContent | null,
  ): void {
    const code: string | null = content === null ? null : linkedCode(link, content.text);
    if (content === null || code === null) {
      this.conflict(diagram, 'deleted');
      return;
    }
    if (hasUnwrittenChanges(diagram)) {
      this.conflict(diagram, 'changed');
      return;
    }
    this.takeFileCode(diagram, { ...link, hash: content.hash }, code);
    if (code !== diagram.code) {
      this.onReloaded(link.path);
    }
  }

  private takeFileCode(diagram: Diagram, link: DiagramFileLink, code: string): void {
    const state: WorkspaceState = this.workspace.getState();
    state.setFileLink(diagram.id, { ...link, code });
    if (code !== diagram.code) {
      const label: string = `Changed in ${fileBaseName(link.path)} outside Nautink`;
      state.applyEdit(code, { label, source: 'external', diagramId: diagram.id });
    }
  }
}
