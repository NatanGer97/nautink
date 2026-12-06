import { newDiagram } from '@nautink/storage/diagrams';
import { describe, expect, it } from 'vitest';

import {
  fileBaseName,
  fileDiagramDrafts,
  findLinkedDiagram,
  hasUnwrittenChanges,
  isMermaidFile,
  linkedCode,
  textWithCode,
} from './file-diagrams.ts';

import type { DiagramFileLink } from '@nautink/storage/records';

const MARKDOWN: string =
  '# Plan\n\n```mermaid\nflowchart LR\n  a --> b\n```\n\nText\n\n```mermaid\npie\n```\n';

function link(fields: Partial<DiagramFileLink> = {}): DiagramFileLink {
  return { path: 'docs/plan.md', block: 0, hash: 'h1', code: 'flowchart LR\n  a --> b', ...fields };
}

describe('file names', () => {
  it('tells .mmd files apart and strips folders and extension', () => {
    expect(isMermaidFile('a/b.MMD')).toBe(true);
    expect(isMermaidFile('a/b.md')).toBe(false);
    expect(fileBaseName('docs/flows/login.mmd')).toBe('login');
    expect(fileBaseName('README')).toBe('README');
  });
});

describe('fileDiagramDrafts', () => {
  it('makes one draft per Mermaid block, numbered when there are several', () => {
    const drafts = fileDiagramDrafts({ path: 'docs/plan.md', text: MARKDOWN, hash: 'h1' });
    expect(drafts.map((draft) => draft.title)).toEqual(['plan 1', 'plan 2']);
    expect(drafts[1]?.file).toEqual({ path: 'docs/plan.md', block: 1, hash: 'h1', code: 'pie' });
    expect(drafts[0]?.titleAuto).toBe(false);
  });

  it('names a single block after the file', () => {
    const drafts = fileDiagramDrafts({ path: 'a.md', text: '```mermaid\npie\n```\n', hash: 'h' });
    expect(drafts.map((draft) => draft.title)).toEqual(['a']);
  });

  it('makes no draft for a .md file without Mermaid', () => {
    expect(fileDiagramDrafts({ path: 'a.md', text: '# Hi\n', hash: 'h' })).toEqual([]);
  });

  it('reads a .mmd file whole, with CRLF made LF, titled from front matter when it has one', () => {
    const plain = fileDiagramDrafts({ path: 'x/login.mmd', text: 'flowchart\r\n', hash: 'h' });
    expect(plain[0]).toMatchObject({ code: 'flowchart\n', title: 'login', titleAuto: false });
    expect(plain[0]?.file.block).toBeNull();
    const titled = fileDiagramDrafts({
      path: 'x/login.mmd',
      text: '---\ntitle: Sign in\n---\nflowchart\n',
      hash: 'h',
    });
    expect(titled[0]).toMatchObject({ title: 'Sign in', titleAuto: true });
  });
});

describe('linkedCode and textWithCode', () => {
  it('finds a block, or null when it is gone', () => {
    expect(linkedCode(link({ block: 1 }), MARKDOWN)).toBe('pie');
    expect(linkedCode(link({ block: 5 }), MARKDOWN)).toBeNull();
    expect(linkedCode(link({ block: null }), 'pie\r\n')).toBe('pie\n');
  });

  it('writes a block in place, or the whole text for a .mmd file', () => {
    expect(textWithCode(link({ block: 1 }), MARKDOWN, 'pie title X')).toBe(
      MARKDOWN.replace('```mermaid\npie\n', '```mermaid\npie title X\n'),
    );
    expect(textWithCode(link({ block: null }), 'old', 'new\n')).toBe('new\n');
  });
});

describe('links', () => {
  it('sees unwritten changes only on a linked diagram whose code moved on', () => {
    const plain = newDiagram({ code: 'pie' });
    expect(hasUnwrittenChanges(plain)).toBe(false);
    expect(hasUnwrittenChanges({ ...plain, file: link({ code: 'pie' }) })).toBe(false);
    expect(hasUnwrittenChanges({ ...plain, file: link({ code: 'flowchart' }) })).toBe(true);
  });

  it('finds the diagram linked to a file and block', () => {
    const a = { ...newDiagram({ code: 'pie' }), file: link({ block: 0 }) };
    const b = { ...newDiagram({ code: 'pie' }), file: link({ block: 1 }) };
    expect(findLinkedDiagram([a, b], 'docs/plan.md', 1)).toBe(b);
    expect(findLinkedDiagram([a, b], 'docs/other.md', 0)).toBeUndefined();
  });
});
