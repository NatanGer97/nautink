import { frontMatterTitle, trimTitle } from '@nautink/storage/auto-title';
import { findMermaidBlocks, replaceMermaidBlock } from '@nautink/storage/mermaid-blocks';

import type { ProjectFileContent } from '@nautink/contracts/project-files';
import type { MermaidBlock } from '@nautink/storage/mermaid-blocks';
import type { Diagram, DiagramFileLink } from '@nautink/storage/records';

// How a project file maps to diagrams (ADR-004): a `.mmd` file is one diagram, its whole text; a
// `.md` file has one diagram per Mermaid block, edited in place.

/** True for a `.mmd` file, which is one diagram. */
export function isMermaidFile(path: string): boolean {
  return path.toLowerCase().endsWith('.mmd');
}

/** The file name without folders or extension. */
export function fileBaseName(path: string): string {
  const name: string = path.split('/').at(-1) ?? path;
  return name.replace(/\.[^.]+$/, '');
}

/** A diagram to create from a file: its code, title and link. */
export type FileDiagramDraft = Pick<Diagram, 'code' | 'title' | 'titleAuto'> & {
  file: DiagramFileLink;
};

function mermaidFileDraft(content: ProjectFileContent): FileDiagramDraft {
  const code: string = content.text.replace(/\r\n/g, '\n');
  const title: string = frontMatterTitle(code);
  const link: DiagramFileLink = { path: content.path, block: null, hash: content.hash, code };
  if (title === '') {
    return { code, title: trimTitle(fileBaseName(content.path)), titleAuto: false, file: link };
  }
  return { code, title: trimTitle(title), titleAuto: true, file: link };
}

function blockDraft(
  content: ProjectFileContent,
  block: MermaidBlock,
  count: number,
): FileDiagramDraft {
  const base: string = fileBaseName(content.path);
  const title: string = count > 1 ? `${base} ${String(block.index + 1)}` : base;
  return {
    code: block.code,
    title: trimTitle(title),
    titleAuto: false,
    file: { path: content.path, block: block.index, hash: content.hash, code: block.code },
  };
}

/** One draft per diagram in the file: one for a `.mmd` file, one per Mermaid block in a `.md`. */
export function fileDiagramDrafts(content: ProjectFileContent): FileDiagramDraft[] {
  if (isMermaidFile(content.path)) {
    return [mermaidFileDraft(content)];
  }
  const blocks: MermaidBlock[] = findMermaidBlocks(content.text);
  return blocks.map((block) => blockDraft(content, block, blocks.length));
}

/** The code the linked diagram has in the file's current text, or `null` when its block is gone. */
export function linkedCode(link: DiagramFileLink, text: string): string | null {
  if (link.block === null) {
    return text.replace(/\r\n/g, '\n');
  }
  return findMermaidBlocks(text)[link.block]?.code ?? null;
}

/** The file's text with the diagram's code written in, everything else kept. */
export function textWithCode(link: DiagramFileLink, text: string, code: string): string {
  if (link.block === null) {
    return code;
  }
  return replaceMermaidBlock(text, link.block, code);
}

/** True when the diagram has changes not yet written to its file. */
export function hasUnwrittenChanges(diagram: Diagram): boolean {
  return diagram.file !== undefined && diagram.file.code !== diagram.code;
}

/** The diagram linked to this file and block, if one is open in the workspace. */
export function findLinkedDiagram(
  diagrams: readonly Diagram[],
  path: string,
  block: number | null,
): Diagram | undefined {
  return diagrams.find((diagram) => diagram.file?.path === path && diagram.file.block === block);
}
