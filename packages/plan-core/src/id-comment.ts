import { group } from './parsed.ts';

// Item ids in plan files (ADR-005): an HTML comment at the end of a Markdown line, or a Mermaid
// comment on the first line of a `.mmd` file.

const TRAILING_ID: RegExp = /\s*<!--\s*nautink:item\s+(\S+)\s*-->\s*$/;
const WHOLE_LINE_ID: RegExp = /^\s*<!--\s*nautink:item\s+(\S+)\s*-->\s*$/;
const MERMAID_ID: RegExp = /^\s*%%\s*nautink:item\s+(\S+)(?:\s+(\S+))?\s*$/;

/** A Markdown line split into its visible text and its id comment. */
export interface IdSplit {
  text: string;
  id: string | null;
}

/** Splits the id comment off the end of a Markdown line. */
export function splitIdComment(text: string): IdSplit {
  const match: RegExpExecArray | null = TRAILING_ID.exec(text);
  if (match === null) {
    return { text: text.trim(), id: null };
  }
  return { text: text.slice(0, match.index).trim(), id: group(match, 1) };
}

/** The id of a line that is only an id comment (the line before a Mermaid block), or `null`. */
export function wholeLineId(text: string): string | null {
  return WHOLE_LINE_ID.exec(text)?.[1] ?? null;
}

/** The `%% nautink:item <id> [kind]` line of a `.mmd` file. */
export interface MermaidIdLine {
  id: string;
  extra: string | null;
}

/** Reads a `.mmd` file's id line, or `null` when the line is not one. */
export function mermaidIdLine(text: string): MermaidIdLine | null {
  const match: RegExpExecArray | null = MERMAID_ID.exec(text);
  if (match === null) {
    return null;
  }
  return { id: group(match, 1), extra: match[2] ?? null };
}
