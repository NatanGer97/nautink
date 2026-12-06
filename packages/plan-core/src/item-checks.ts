import { PLAN_LIMITS } from '@nautink/contracts/plan-proposal';

import { headingText, scanLines } from './lines.ts';

import type { SourceLine } from './lines.ts';
import type { PlanItem } from '@nautink/contracts/plan';

// What an item must hold so its file reads back the same (ADR-005) and stays within ADR-006's limits.
// Each check returns the problem in words, or `null`.

/** UTF-8 code unit limits: one byte below 0x80, two below 0x800, three below 0x10000, else four. */
const TWO_BYTES_FROM: number = 0x80;
const THREE_BYTES_FROM: number = 0x800;
const FOUR_BYTES_FROM: number = 0x10000;
const UTF8_STEPS: readonly number[] = [TWO_BYTES_FROM, THREE_BYTES_FROM, FOUR_BYTES_FROM];

/** The size of `text` in UTF-8 bytes. */
function bytes(text: string): number {
  let total: number = 0;
  for (const char of text) {
    const code: number = char.codePointAt(0) ?? 0;
    total += 1 + UTF8_STEPS.filter((step: number) => code >= step).length;
  }
  return total;
}

/** Labels a one-line field may not hold, because the reader would split the line there. */
const LABELS: RegExp = /\s(?:Source|Choices|Answer):/;

type Field = [string, string];

function each(name: string, values: readonly string[]): Field[] {
  return values.map((value: string): Field => [name, value]);
}

/** The one-line text fields of an item, by name. */
function lineFields(item: PlanItem): Field[] {
  switch (item.kind) {
    case 'note':
      return [['text', item.text]];
    case 'question':
      return [['text', item.text], ...each('choices', item.choices)];
    case 'option':
      return [['title', item.title], ...each('pros', item.pros), ...each('cons', item.cons)];
    case 'task':
      return [
        ['title', item.title],
        ['acceptance', item.acceptance],
        ...each('assignee', item.assignee === null ? [] : [item.assignee]),
      ];
    case 'section':
      return [['heading', item.heading]];
    default:
      return [['title', item.title]];
  }
}

/** List entries, written comma-separated, so they may not hold a comma. */
function listFields(item: PlanItem): [string, string][] {
  if (item.kind === 'task') {
    return [...item.dependsOn, ...item.touches].map((entry: string): [string, string] => [
      'list',
      entry,
    ]);
  }
  return item.kind === 'question'
    ? item.choices.map((c: string): [string, string] => ['choices', c])
    : [];
}

function checkLines(item: PlanItem): string | null {
  const broken: Field | undefined = lineFields(item).find(
    ([, value]) => value.includes('\n') || value.trim() !== value || LABELS.test(value),
  );
  if (broken !== undefined) {
    return `"${broken[0]}" must be one line with no leading or trailing spaces, and no "Source:", "Choices:" or "Answer:".`;
  }
  const comma: Field | undefined = listFields(item).find(([, value]) => value.includes(','));
  return comma === undefined ? null : `"${comma[1]}" holds a comma; list entries cannot.`;
}

/** `source` is an http(s) URL or a path inside the repo. */
function checkSource(source: string | null): string | null {
  if (source === null || /^https?:\/\/\S+$/.test(source)) {
    return null;
  }
  const isRelative: boolean =
    source !== '' &&
    !source.startsWith('/') &&
    !source.split('/').includes('..') &&
    !/\s/.test(source);
  return isRelative ? null : `"${source}" is not a repo path or an http(s) link.`;
}

/** Heading levels that end a section in `plan.md`. */
const TITLE_LEVEL: number = 1;
const SECTION_LEVEL: number = 2;
const SECTION_BREAKS: readonly number[] = [TITLE_LEVEL, SECTION_LEVEL];

function checkSection(markdown: string): string | null {
  const heading: SourceLine | undefined = scanLines(markdown).find((source: SourceLine) =>
    SECTION_BREAKS.some((level: number) => headingText(source, level) !== null),
  );
  return heading === undefined
    ? null
    : `the section text has a "#" or "##" heading ("${heading.text}"); use "###" or deeper.`;
}

const FENCE_LINE: RegExp = /^ {0,3}(?:`{3,}|~{3,})/m;

function checkDiagram(code: string, file: string): string | null {
  if (bytes(code) > PLAN_LIMITS.diagramBytes) {
    return `the diagram is larger than ${String(PLAN_LIMITS.diagramBytes / BYTES_PER_KB)} KB.`;
  }
  return file === 'plan.md' && FENCE_LINE.test(code)
    ? 'the diagram code has a code fence line.'
    : null;
}

const BYTES_PER_KB: number = 1000;

function checkKind(item: PlanItem): string | null {
  switch (item.kind) {
    case 'note':
      return checkSource(item.source);
    case 'section':
      return checkSection(item.markdown);
    case 'diagram':
      return checkDiagram(item.code, item.file);
    case 'task':
      return /^T\d+$/.test(item.key)
        ? null
        : `the task key "${item.key}" must be T and a number, as in T3.`;
    default:
      return null;
  }
}

function textBytes(item: PlanItem): number {
  return bytes(JSON.stringify(item.kind === 'diagram' ? { ...item, code: '' } : item));
}

/** What is wrong with an item, or `null` when it can be written. */
export function checkItemText(item: PlanItem): string | null {
  if (textBytes(item) > PLAN_LIMITS.itemTextBytes) {
    return `the item holds more than ${String(PLAN_LIMITS.itemTextBytes / BYTES_PER_KB)} KB of text.`;
  }
  return checkLines(item) ?? checkKind(item);
}
