import { PLAN_FORMAT, planMetaSchema } from '@nautink/contracts/plan';

import { PlanFormatError } from './errors.ts';
import { group } from './parsed.ts';

import type { PlanMeta } from '@nautink/contracts/plan';
import type { z } from 'zod';

// The `plan.md` front matter (ADR-005). Only the plain `key: value` and `key: [a, b]` forms the format
// uses are read; anything else is an explicit error, not a guess.

const FILE: string = 'plan.md';
const DELIMITER: string = '---';
const ENTRY: RegExp = /^([A-Za-z][\w-]*):\s*(.*)$/;
/** The capture group that holds the value after the label. */
const VALUE_GROUP: number = 2;

/** One `key: value` line. */
interface Entry {
  value: string | string[];
  line: number;
}

/** The front matter's values, and the index of the first line after it. */
export interface FrontMatter {
  meta: PlanMeta;
  bodyStart: number;
}

/** A double-quoted value, read with its escapes (`\"`, `\\`, `\n`, …) as YAML and JSON share them. */
function readDoubleQuoted(value: string, line: number): string {
  try {
    return String(JSON.parse(value));
  } catch {
    const message: string = `${value} is not a valid quoted value: write \\" for a quote and \\\\ for a backslash inside it.`;
    throw new PlanFormatError(FILE, line, message);
  }
}

function unquote(value: string, line: number): string {
  const trimmed: string = value.trim();
  if (/^".*"$/s.test(trimmed)) {
    return readDoubleQuoted(trimmed, line);
  }
  return /^'.*'$/s.test(trimmed) ? trimmed.slice(1, -1).replaceAll("''", "'") : trimmed;
}

function parseValue(raw: string, line: number): string | string[] {
  const trimmed: string = raw.trim();
  if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) {
    return unquote(trimmed, line);
  }
  const inner: string = trimmed.slice(1, -1).trim();
  return inner === '' ? [] : inner.split(',').map((item: string) => unquote(item, line));
}

/** Line 1 is the opening `---`, so the first entry is on line 2. */
const FIRST_ENTRY_LINE: number = 2;

function readEntry(entries: Map<string, Entry>, text: string, line: number): void {
  if (text.trim() === '' || text.trimStart().startsWith('#')) {
    return;
  }
  const match: RegExpExecArray | null = ENTRY.exec(text);
  if (match === null) {
    const message: string = `Expected "key: value" in the front matter, got "${text}".`;
    throw new PlanFormatError(FILE, line, message);
  }
  const key: string = group(match, 1);
  if (entries.has(key)) {
    throw new PlanFormatError(FILE, line, `"${key}" is set twice in the front matter.`);
  }
  entries.set(key, { value: parseValue(group(match, VALUE_GROUP), line), line });
}

function readEntries(lines: readonly string[], end: number): Map<string, Entry> {
  const entries: Map<string, Entry> = new Map<string, Entry>();
  lines.slice(1, end).forEach((text: string, index: number) => {
    readEntry(entries, text, index + FIRST_ENTRY_LINE);
  });
  return entries;
}

function checkFormat(entries: ReadonlyMap<string, Entry>): void {
  const format: Entry | undefined = entries.get('nautink');
  if (format === undefined) {
    throw new PlanFormatError(FILE, 1, `The front matter has no "nautink: ${PLAN_FORMAT}" line.`);
  }
  if (format.value === PLAN_FORMAT) {
    return;
  }
  const version: string = String(format.value);
  const message: string = /^plan\/\d+$/.test(version)
    ? `This plan is format ${version}; this Nautink reads ${PLAN_FORMAT}. Update Nautink to open it.`
    : `"${version}" is not a plan format. Use "nautink: ${PLAN_FORMAT}".`;
  throw new PlanFormatError(FILE, format.line, message);
}

function toMeta(entries: ReadonlyMap<string, Entry>): PlanMeta {
  const raw: Record<string, unknown> = Object.fromEntries(
    [...entries].map(([key, entry]: [string, Entry]) => [key, entry.value]),
  );
  const parsed: z.ZodSafeParseResult<PlanMeta> = planMetaSchema.safeParse(raw);
  if (parsed.success) {
    return parsed.data;
  }
  const issue: z.core.$ZodIssue | undefined = parsed.error.issues[0];
  const key: string = String(issue?.path[0] ?? '');
  const line: number = entries.get(key)?.line ?? 1;
  throw new PlanFormatError(FILE, line, `Front matter "${key}": ${issue?.message ?? 'invalid'}`);
}

/** Reads `plan.md`'s front matter. Throws `PlanFormatError` for anything it cannot read. */
export function readFrontMatter(lines: readonly string[]): FrontMatter {
  if (lines[0]?.trim() !== DELIMITER) {
    throw new PlanFormatError(FILE, 1, 'plan.md must start with front matter (a "---" line).');
  }
  const end: number = lines.findIndex(
    (text: string, index: number) => index > 0 && text.trim() === DELIMITER,
  );
  if (end === -1) {
    throw new PlanFormatError(FILE, 1, 'The front matter has no closing "---" line.');
  }
  const entries: Map<string, Entry> = readEntries(lines, end);
  checkFormat(entries);
  return { meta: toMeta(entries), bodyStart: end + 1 };
}
