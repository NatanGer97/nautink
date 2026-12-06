import { readFrontMatter } from './front-matter.ts';
import { splitIdComment, wholeLineId } from './id-comment.ts';
import { blockCode, headingText, scanLines } from './lines.ts';
import { mermaidTitle } from './mermaid-title.ts';

import type { FrontMatter } from './front-matter.ts';
import type { IdSplit } from './id-comment.ts';
import type { SourceLine } from './lines.ts';
import type { ParsedItem } from './parsed.ts';
import type { PlanMeta } from '@nautink/contracts/plan';

// `plan.md` (ADR-005): front matter, then the plan document. A `##` heading with an id comment is a
// section item, up to the next heading or diagram item; a Mermaid block with an id comment on the
// line before it is a diagram item.
// Headings and blocks with no id, and all other text, are not modelled and stay as they are.

export const PLAN_FILE: string = 'plan.md';

const TITLE_LEVEL: number = 1;
const SECTION_LEVEL: number = 2;

/** What `plan.md` holds. */
export interface PlanMarkdown {
  meta: PlanMeta;
  items: ParsedItem[];
}

/** Where a section's text ends: a `#` or `##` heading, or the id comment of a diagram item. */
function endsSection(source: SourceLine): boolean {
  const isHeading: boolean =
    headingText(source, TITLE_LEVEL) !== null || headingText(source, SECTION_LEVEL) !== null;
  return isHeading || (source.fence === 'none' && wholeLineId(source.text) !== null);
}

function sectionBody(lines: readonly SourceLine[], headingIndex: number): string {
  const rest: readonly SourceLine[] = lines.slice(headingIndex + 1);
  const end: number = rest.findIndex(endsSection);
  const body: readonly SourceLine[] = end === -1 ? rest : rest.slice(0, end);
  return body
    .map((source: SourceLine) => source.text)
    .join('\n')
    .trim();
}

function sectionAt(
  lines: readonly SourceLine[],
  source: SourceLine,
  index: number,
): ParsedItem | null {
  const heading: string | null = headingText(source, SECTION_LEVEL);
  if (heading === null) {
    return null;
  }
  const split: IdSplit = splitIdComment(heading);
  if (split.id === null) {
    return null;
  }
  return {
    item: { kind: 'section', id: '', heading: split.text, markdown: sectionBody(lines, index) },
    id: split.id,
    location: { file: PLAN_FILE, line: source.line },
  };
}

function previousText(lines: readonly SourceLine[], index: number): string {
  const before: SourceLine | undefined = lines
    .slice(0, index)
    .findLast((source: SourceLine) => source.text.trim() !== '');
  return before?.text ?? '';
}

function diagramItem(code: string, line: number, id: string): ParsedItem {
  const title: string = mermaidTitle(code) ?? 'Diagram';
  return {
    item: { kind: 'diagram', id: '', title, code, diagramKind: 'target', file: PLAN_FILE },
    id,
    location: { file: PLAN_FILE, line },
  };
}

function diagramAt(
  lines: readonly SourceLine[],
  source: SourceLine,
  index: number,
): ParsedItem | null {
  if (source.fence !== 'open' || source.info.split(/\s/)[0] !== 'mermaid') {
    return null;
  }
  const id: string | null = wholeLineId(previousText(lines, index));
  return id === null ? null : diagramItem(blockCode(lines, index), source.line, id);
}

/** Reads `plan.md`. Throws `PlanFormatError` when its front matter cannot be read. */
export function readPlanMarkdown(text: string): PlanMarkdown {
  const lines: SourceLine[] = scanLines(text);
  const front: FrontMatter = readFrontMatter(lines.map((source: SourceLine) => source.text));
  const body: SourceLine[] = lines.slice(front.bodyStart);
  const items: ParsedItem[] = body.flatMap((source: SourceLine, index: number) => {
    const found: ParsedItem | null =
      sectionAt(body, source, index) ?? diagramAt(body, source, index);
    return found === null ? [] : [found];
  });
  return { meta: front.meta, items };
}
