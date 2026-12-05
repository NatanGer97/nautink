import { mermaidIdLine } from './id-comment.ts';
import { mermaidTitle } from './mermaid-title.ts';
import { planWarning } from './parsed.ts';

import type { MermaidIdLine } from './id-comment.ts';
import type { ParsedFile } from './parsed.ts';
import type { DiagramKind, PlanProblem } from '@nautink/contracts/plan';

// A `.mmd` file in the plan folder is one diagram item (ADR-004, ADR-005). Its first line is the id
// comment, `%% nautink:item d2` or `%% nautink:item d2 current`; the code is everything after it.

function fileBaseName(file: string): string {
  return file.slice(file.lastIndexOf('/') + 1).replace(/\.mmd$/i, '');
}

function diagramKind(idLine: MermaidIdLine | null, file: string): [DiagramKind, PlanProblem[]] {
  const extra: string | null = idLine?.extra ?? null;
  if (extra === null || extra === 'target') {
    return ['target', []];
  }
  if (extra === 'current') {
    return ['current', []];
  }
  const message: string = `"${extra}" is not a diagram kind, so the diagram is read as a target. Use current or target.`;
  return ['target', [planWarning({ file, line: 1 }, message)]];
}

/** Reads one `.mmd` file of the plan folder. */
export function readMermaidFile(file: string, text: string): ParsedFile {
  // The file's last newline ends the file, not the code, so the code reads the same as it is written.
  const lines: string[] = text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  const idLine: MermaidIdLine | null = mermaidIdLine(lines[0] ?? '');
  const code: string = (idLine === null ? lines : lines.slice(1)).join('\n');
  const [kind, problems] = diagramKind(idLine, file);
  const title: string = mermaidTitle(code) ?? fileBaseName(file);
  return {
    items: [
      {
        item: { kind: 'diagram', id: '', title, code, diagramKind: kind, file },
        id: idLine?.id ?? null,
        location: { file, line: 1 },
      },
    ],
    problems,
  };
}
