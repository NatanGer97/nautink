import { describe, expect, it } from 'vitest';

import {
  MermaidBlockNotFoundError,
  findMermaidBlocks,
  replaceMermaidBlock,
} from './mermaid-blocks.ts';

const DOC: string = [
  '# Plan',
  '',
  '```mermaid',
  'flowchart TD',
  '  A --> B',
  '```',
  '',
  'Text between.',
  '',
  '~~~~ mermaid title',
  'sequenceDiagram',
  '~~~~',
  '',
  '```ts',
  'const x = 1;',
  '```',
  '',
].join('\n');

describe('findMermaidBlocks', () => {
  it('finds each block with its code and offsets, and skips other fences', () => {
    const blocks = findMermaidBlocks(DOC);
    expect(blocks.map((block) => block.code)).toEqual([
      'flowchart TD\n  A --> B',
      'sequenceDiagram',
    ]);
    expect(DOC.slice(blocks[0]?.start, blocks[0]?.end)).toBe('flowchart TD\n  A --> B\n');
    expect(blocks.map((block) => block.index)).toEqual([0, 1]);
  });

  it('reads CRLF files with \\n code', () => {
    const crlf = DOC.replace(/\n/g, '\r\n');
    expect(findMermaidBlocks(crlf).map((block) => block.code)).toEqual([
      'flowchart TD\n  A --> B',
      'sequenceDiagram',
    ]);
  });

  it('needs a closing fence at least as long as the opening one, of the same kind', () => {
    const text = '````mermaid\nA\n```\n~~~~\nB\n````\nafter';
    expect(findMermaidBlocks(text)[0]?.code).toBe('A\n```\n~~~~\nB');
  });

  it('runs an unclosed block to the end, and finds nothing in plain text', () => {
    expect(findMermaidBlocks('```mermaid\nflowchart LR')[0]?.code).toBe('flowchart LR');
    expect(findMermaidBlocks('no blocks here\n')).toEqual([]);
    expect(findMermaidBlocks('')).toEqual([]);
  });

  it('does not take mermaidx or a deeply indented fence for a block', () => {
    expect(findMermaidBlocks('```mermaidx\nA\n```\n    ```mermaid\nB\n```')).toEqual([]);
  });
});

describe('replaceMermaidBlock', () => {
  it.each([
    ['LF', DOC],
    ['CRLF', DOC.replace(/\n/g, '\r\n')],
    ['no final line break', DOC.trimEnd()],
    ['unclosed at the end', '# T\n```mermaid\nflowchart LR'],
    ['unclosed with a final break', '```mermaid\nflowchart LR\n'],
    ['empty block', '```mermaid\n```\n'],
  ])('keeps the text byte for byte when the code is unchanged (%s)', (...[, text]) => {
    for (const block of findMermaidBlocks(text)) {
      expect(replaceMermaidBlock(text, block.index, block.code)).toBe(text);
    }
  });

  it('changes only the chosen block', () => {
    const next = replaceMermaidBlock(DOC, 1, 'sequenceDiagram\n  A->>B: hi\n');
    expect(next).toBe(DOC.replace('sequenceDiagram\n~~~~', 'sequenceDiagram\n  A->>B: hi\n~~~~'));
  });

  it('writes the file own line breaks', () => {
    const crlf = '```mermaid\r\nA\r\n```\r\n';
    expect(replaceMermaidBlock(crlf, 0, 'B\nC')).toBe('```mermaid\r\nB\r\nC\r\n```\r\n');
  });

  it('fills an empty block and an opening fence on the last line', () => {
    expect(replaceMermaidBlock('```mermaid\n```', 0, 'A')).toBe('```mermaid\nA\n```');
    expect(replaceMermaidBlock('```mermaid', 0, 'A')).toBe('```mermaid\nA');
    expect(replaceMermaidBlock('```mermaid', 0, '')).toBe('```mermaid');
  });

  it('throws for a block the text does not have', () => {
    expect(() => replaceMermaidBlock(DOC, 2, 'x')).toThrow(MermaidBlockNotFoundError);
    expect(() => replaceMermaidBlock(DOC, 2, 'x')).toThrow('The file has no Mermaid block 3.');
  });
});
