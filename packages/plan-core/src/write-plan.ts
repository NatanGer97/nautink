import { BRAINSTORM_FILE } from './brainstorm-markdown.ts';
import { wholeLineId } from './id-comment.ts';
import { headingLevel, headingText, scanLines } from './lines.ts';
import { OPTIONS_FILE } from './options-markdown.ts';
import { PLAN_FILE } from './plan-markdown.ts';
import {
  QUESTIONS_HEADING,
  renderFrontMatter,
  renderMermaidFile,
  renderNote,
  renderOption,
  renderPlanDiagram,
  renderQuestion,
  renderSection,
  renderTask,
  TAG_HEADINGS,
} from './render-items.ts';
import { TASKS_FILE } from './tasks-markdown.ts';

import type { SourceLine } from './lines.ts';
import type { PlanFiles, PlanReadResult } from './read-plan.ts';
import type { ItemLocation, Plan, PlanItem } from '@nautink/contracts/plan';

// Writes a changed plan back into its files (ADR-005) by patching only the lines of the items that
// changed: hand-written text Nautink does not model stays exactly as it was. New items go at the end
// of their group; a diagram of its own is a new `.mmd` file.

/** Replace `count` lines from line `start` (1-based) with `lines`. `count` 0 inserts before `start`. */
interface Edit {
  start: number;
  count: number;
  lines: string[];
  /** Edits at the same line apply in this order. */
  order: number;
}

/** Lines to insert; list lines go straight under the list above them. */
interface Block {
  lines: readonly string[];
  isListLine?: boolean;
}

/** The new text of each file that changes; `null` deletes the file. */
export type PlanFileChanges = Map<string, string | null>;

function sameItem(a: PlanItem, b: PlanItem): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** The deepest heading that ends an item's block: `##`. */
const BLOCK_LEVEL: number = 2;

/** True for a heading of `level` or higher (fewer `#`). */
function isHeadingUpTo(source: SourceLine, level: number): boolean {
  const found: number | null = headingLevel(source);
  return found !== null && found <= level;
}

/** Where an item's block ends: a `#` or `##` heading, or the id comment of a diagram item. */
function isBreak(source: SourceLine): boolean {
  return (
    isHeadingUpTo(source, BLOCK_LEVEL) ||
    (source.fence === 'none' && wholeLineId(source.text) !== null)
  );
}

/** The last line of a block that starts at `start`: up to the next `#`/`##` heading, blank lines trimmed. */
function blockEnd(lines: readonly SourceLine[], start: number): number {
  const next: SourceLine | undefined = lines.slice(start).find(isBreak);
  let end: number = next === undefined ? lines.length : next.line - 1;
  while (end > start && (lines[end - 1]?.text.trim() ?? '') === '') {
    end -= 1;
  }
  return end;
}

/** The lines of a Mermaid block in `plan.md`: its id comment line through the closing fence. */
function diagramSpan(lines: readonly SourceLine[], open: number): [number, number] {
  const idLine: SourceLine | undefined = lines
    .slice(0, open - 1)
    .findLast((source: SourceLine) => source.text.trim() !== '');
  const close: SourceLine | undefined = lines
    .slice(open)
    .find((source: SourceLine) => source.fence === 'close');
  return [idLine?.line ?? open, close?.line ?? lines.length];
}

/** The first and last line an item takes in its file. */
function itemSpan(
  lines: readonly SourceLine[],
  item: PlanItem,
  at: ItemLocation,
): [number, number] {
  if (item.kind === 'note' || item.kind === 'question') {
    return [at.line, at.line];
  }
  if (item.kind === 'diagram') {
    return diagramSpan(lines, at.line);
  }
  return [at.line, blockEnd(lines, at.line)];
}

function renderLines(item: PlanItem): string[] {
  switch (item.kind) {
    case 'note':
      return [renderNote(item)];
    case 'question':
      return [renderQuestion(item)];
    case 'option':
      return renderOption(item);
    case 'task':
      return renderTask(item);
    case 'section':
      return renderSection(item);
    default:
      return renderPlanDiagram(item);
  }
}

/** The file a new item goes in. A diagram is not asked: it has a file of its own. */
function fileOf(item: PlanItem): string {
  switch (item.kind) {
    case 'note':
    case 'question':
      return BRAINSTORM_FILE;
    case 'option':
      return OPTIONS_FILE;
    case 'task':
      return TASKS_FILE;
    default:
      return PLAN_FILE;
  }
}

/** Collects the edits for every file, then applies them bottom-up so line numbers stay true. */
class PlanWriter {
  readonly changes: PlanFileChanges = new Map<string, string | null>();
  private readonly edits: Map<string, Edit[]> = new Map<string, Edit[]>();
  private readonly lines: Map<string, SourceLine[]> = new Map<string, SourceLine[]>();
  private order: number = 0;

  private readonly files: PlanFiles;

  constructor(files: PlanFiles) {
    this.files = files;
  }

  linesOf(file: string): SourceLine[] {
    const cached: SourceLine[] | undefined = this.lines.get(file);
    if (cached !== undefined) {
      return cached;
    }
    const text: string | undefined = this.files.get(file);
    const scanned: SourceLine[] = text === undefined ? [] : scanLines(text.replace(/\n$/, ''));
    this.lines.set(file, scanned);
    return scanned;
  }

  edit(file: string, edit: Omit<Edit, 'order'>): void {
    this.order += 1;
    const list: Edit[] = this.edits.get(file) ?? [];
    list.push({ ...edit, order: this.order });
    this.edits.set(file, list);
  }

  /**
   * Puts `block` after the last non-blank line before line `before`, with a blank line above it
   * unless `isListLine` (a list item joins the list above it).
   */
  insertBefore(file: string, before: number, block: Block): void {
    const lines: SourceLine[] = this.linesOf(file);
    const last: SourceLine | undefined = lines
      .slice(0, before - 1)
      .findLast((source: SourceLine) => source.text.trim() !== '');
    const isTight: boolean = last === undefined || block.isListLine === true;
    const spaced: string[] = isTight ? [...block.lines] : ['', ...block.lines];
    this.edit(file, { start: (last?.line ?? 0) + 1, count: 0, lines: spaced });
  }

  finish(): PlanFileChanges {
    for (const [file, edits] of this.edits) {
      this.changes.set(file, applyEdits(this.linesOf(file), edits));
    }
    return this.changes;
  }
}

function applyEdits(source: readonly SourceLine[], edits: readonly Edit[]): string {
  const lines: string[] = source.map((entry: SourceLine) => entry.text);
  [...edits]
    .sort((a: Edit, b: Edit) => b.start - a.start || b.order - a.order)
    .forEach((edit: Edit) => {
      lines.splice(edit.start - 1, edit.count, ...edit.lines);
    });
  return `${lines.join('\n')}\n`;
}

/** The `##` heading a new brainstorm item goes under. */
function brainstormHeading(item: PlanItem): string {
  return item.kind === 'note' ? TAG_HEADINGS[item.tag] : QUESTIONS_HEADING;
}

/** The line a heading's group ends before: the next heading of `level` or higher, or the end. */
function groupEnd(lines: readonly SourceLine[], from: number, level: number): number {
  const next: SourceLine | undefined = lines
    .slice(from)
    .find((source: SourceLine) => isHeadingUpTo(source, level));
  return next === undefined ? lines.length + 1 : next.line;
}

function findHeading(
  lines: readonly SourceLine[],
  level: number,
  text: string,
): SourceLine | undefined {
  return lines.find(
    (source: SourceLine) => headingText(source, level)?.toLowerCase() === text.toLowerCase(),
  );
}

/** Adds new items under a heading of `level`, making the heading at the end when it is missing. */
function addUnderHeading(
  writer: PlanWriter,
  target: { file: string; level: number; heading: string },
  block: readonly string[],
): void {
  const lines: SourceLine[] = writer.linesOf(target.file);
  const heading: SourceLine | undefined = findHeading(lines, target.level, target.heading);
  if (heading === undefined) {
    const title: string = `${'#'.repeat(target.level)} ${target.heading}`;
    writer.insertBefore(target.file, lines.length + 1, { lines: [title, '', ...block] });
    return;
  }
  const isList: boolean = target.file === BRAINSTORM_FILE;
  const end: number = groupEnd(lines, heading.line, target.level);
  writer.insertBefore(target.file, end, { lines: block, isListLine: isList });
}

function addBrainstormItems(writer: PlanWriter, items: readonly PlanItem[]): void {
  // Groups whose heading is there come first, so the headings made at the end follow them.
  const lines: SourceLine[] = writer.linesOf(BRAINSTORM_FILE);
  const headings: string[] = [...new Set(items.map(brainstormHeading))].sort(
    (a: string, b: string) =>
      Number(findHeading(lines, BLOCK_LEVEL, a) === undefined) -
      Number(findHeading(lines, BLOCK_LEVEL, b) === undefined),
  );
  headings.forEach((heading: string) => {
    const block: string[] = items
      .filter((item: PlanItem) => brainstormHeading(item) === heading)
      .flatMap(renderLines);
    addUnderHeading(writer, { file: BRAINSTORM_FILE, level: BLOCK_LEVEL, heading }, block);
  });
}

/** An option group's `#` heading. */
const GROUP_LEVEL: number = 1;

/** The option groups of new options, the ones whose `#` heading is there first. */
function optionGroups(lines: readonly SourceLine[], items: readonly PlanItem[]): (string | null)[] {
  const isMissing = (group: string | null): number =>
    Number(group !== null && findHeading(lines, GROUP_LEVEL, group) === undefined);
  return [
    ...new Set(items.map((item: PlanItem) => (item.kind === 'option' ? item.group : null))),
  ].sort((a: string | null, b: string | null) => isMissing(a) - isMissing(b));
}

/** Options with a group go under its `#` heading; options with none go before the first group. */
function addOptions(writer: PlanWriter, items: readonly PlanItem[]): void {
  const lines: SourceLine[] = writer.linesOf(OPTIONS_FILE);
  optionGroups(lines, items).forEach((group: string | null) => {
    const block: string[] = items
      .filter((item: PlanItem) => item.kind === 'option' && item.group === group)
      .flatMap((item: PlanItem) => ['', ...renderLines(item)])
      .slice(1);
    if (group !== null) {
      addUnderHeading(writer, { file: OPTIONS_FILE, level: GROUP_LEVEL, heading: group }, block);
      return;
    }
    const first: SourceLine | undefined = lines.find(
      (s: SourceLine) => headingText(s, GROUP_LEVEL) !== null,
    );
    const spaced: string[] = first === undefined ? block : [...block, ''];
    writer.insertBefore(OPTIONS_FILE, first?.line ?? lines.length + 1, { lines: spaced });
  });
}

/** Adds blocks at the end of a file, a blank line between each. */
function appendBlocks(writer: PlanWriter, file: string, items: readonly PlanItem[]): void {
  const end: number = writer.linesOf(file).length + 1;
  items.forEach((item: PlanItem) => {
    writer.insertBefore(file, end, { lines: renderLines(item) });
  });
}

function addNewItems(writer: PlanWriter, items: readonly PlanItem[]): void {
  const byFile = (file: string): PlanItem[] =>
    items.filter((item: PlanItem) => item.kind !== 'diagram' && fileOf(item) === file);
  addBrainstormItems(writer, byFile(BRAINSTORM_FILE));
  addOptions(writer, byFile(OPTIONS_FILE));
  appendBlocks(writer, TASKS_FILE, byFile(TASKS_FILE));
  appendBlocks(writer, PLAN_FILE, byFile(PLAN_FILE));
  items.forEach((item: PlanItem) => {
    if (item.kind === 'diagram') {
      writer.changes.set(item.file, renderMermaidFile(item));
    }
  });
}

function isOwnFile(item: PlanItem): boolean {
  return item.kind === 'diagram' && item.file !== PLAN_FILE;
}

/** Removes an item's lines and the blank lines after them. */
function removeLines(writer: PlanWriter, file: string, span: [number, number]): void {
  const lines: SourceLine[] = writer.linesOf(file);
  const [start, end] = span;
  let last: number = end;
  while (last < lines.length && (lines[last]?.text.trim() ?? '') === '') {
    last += 1;
  }
  writer.edit(file, { start, count: last - start + 1, lines: [] });
}

/** One item read from the files, and what it is now (`undefined` once removed). */
interface ItemChange {
  before: PlanItem;
  after: PlanItem | undefined;
  at: ItemLocation;
}

/** Rewrites, or removes, one item that was read from the files. */
function patchItem(writer: PlanWriter, { before, after, at }: ItemChange): void {
  if (isOwnFile(before)) {
    writer.changes.set(at.file, after?.kind === 'diagram' ? renderMermaidFile(after) : null);
    return;
  }
  const span: [number, number] = itemSpan(writer.linesOf(at.file), before, at);
  if (after === undefined) {
    removeLines(writer, at.file, span);
    return;
  }
  writer.edit(at.file, { start: span[0], count: span[1] - span[0] + 1, lines: renderLines(after) });
}

function patchExisting(writer: PlanWriter, read: PlanReadResult, after: Plan): void {
  const next: Map<string, PlanItem> = new Map<string, PlanItem>(
    after.items.map((item: PlanItem) => [item.id, item]),
  );
  const newIds: Set<string> = new Set<string>(read.newIds);
  read.plan.items.forEach((before: PlanItem) => {
    const item: PlanItem | undefined = next.get(before.id);
    const at: ItemLocation | undefined = read.locations[before.id];
    const isSame: boolean = item !== undefined && sameItem(before, item) && !newIds.has(before.id);
    if (at !== undefined && !isSame) {
      patchItem(writer, { before, after: item, at });
    }
  });
}

function patchFrontMatter(writer: PlanWriter, read: PlanReadResult, after: Plan): void {
  if (JSON.stringify(read.plan.meta) === JSON.stringify(after.meta)) {
    return;
  }
  const lines: SourceLine[] = writer.linesOf(PLAN_FILE);
  const close: SourceLine | undefined = lines.find(
    (source: SourceLine) => source.line > 1 && source.text.trim() === '---',
  );
  writer.edit(PLAN_FILE, {
    start: 1,
    count: close?.line ?? 0,
    lines: renderFrontMatter(after.meta),
  });
}

/**
 * The file changes that turn the plan as read (`read`, from `files`) into `after`. Only the lines of
 * items that changed, were added or removed, or get an id for the first time are touched. Layout is
 * written separately (`writeLayout`).
 */
export function writePlanChanges(
  files: PlanFiles,
  read: PlanReadResult,
  after: Plan,
): PlanFileChanges {
  const writer: PlanWriter = new PlanWriter(files);
  const known: Set<string> = new Set<string>(read.plan.items.map((item: PlanItem) => item.id));
  patchFrontMatter(writer, read, after);
  patchExisting(writer, read, after);
  addNewItems(
    writer,
    after.items.filter((item: PlanItem) => !known.has(item.id)),
  );
  return writer.finish();
}
