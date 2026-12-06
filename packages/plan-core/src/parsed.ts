import type { ItemLocation, PlanItem, PlanProblem } from '@nautink/contracts/plan';

/**
 * An item as one file reads it, before ids are checked across the plan. `id` is the id its comment
 * gives, or `null` for an item made by hand; `item.id` is filled in by `resolveIds`.
 */
export interface ParsedItem {
  item: PlanItem;
  id: string | null;
  location: ItemLocation;
}

/** What one plan file yields. */
export interface ParsedFile {
  items: ParsedItem[];
  problems: PlanProblem[];
}

/** A problem that stops Nautink from writing the plan. */
export function planError(location: ItemLocation, message: string): PlanProblem {
  return { severity: 'error', file: location.file, line: location.line, message };
}

/** A problem Nautink reads past, and says so. */
export function planWarning(location: ItemLocation, message: string): PlanProblem {
  return { severity: 'warning', file: location.file, line: location.line, message };
}

/** Capture group `index` of a match; `''` when that group took no part in it. */
export function group(match: RegExpExecArray, index: number): string {
  return match[index] ?? '';
}

/** Strips one pair of backticks around a value, as in `` Source: `src/a.ts` ``. */
export function unquoteCode(value: string): string {
  const trimmed: string = value.trim();
  return /^`[^`]*`$/.test(trimmed) ? trimmed.slice(1, -1) : trimmed;
}

/** A comma-separated list, each entry trimmed and unquoted, empty entries dropped. */
export function splitList(value: string): string[] {
  return value
    .split(',')
    .map(unquoteCode)
    .filter((entry: string) => entry !== '');
}
