// Markdown read line by line, with code fences marked, so a `##` inside a fence is not a heading.

/** Where a line sits relative to a code fence. */
export type FenceRole = 'none' | 'open' | 'body' | 'close';

export interface SourceLine {
  text: string;
  /** 1-based line number in the file. */
  line: number;
  fence: FenceRole;
  /** The info string of the fence this line opens, such as `mermaid`; `''` otherwise. */
  info: string;
}

const FENCE: RegExp = /^ {0,3}(`{3,}|~{3,})(.*)$/;

/** True when `run` closes a fence opened with `marker`: same character, at least as many. */
function closes(run: string, rest: string, marker: string): boolean {
  return rest.trim() === '' && run.startsWith(marker.charAt(0)) && run.length >= marker.length;
}

/** Tracks one open fence across lines. */
class FenceTracker {
  private marker: string | null = null;

  step(text: string): { fence: FenceRole; info: string } {
    const match: RegExpExecArray | null = FENCE.exec(text);
    const run: string = match?.[1] ?? '';
    const rest: string = match?.[2] ?? '';
    if (this.marker === null) {
      this.marker = match === null ? null : run;
      return match === null ? { fence: 'none', info: '' } : { fence: 'open', info: rest.trim() };
    }
    if (match !== null && closes(run, rest, this.marker)) {
      this.marker = null;
      return { fence: 'close', info: '' };
    }
    return { fence: 'body', info: '' };
  }
}

/** Splits text into lines (LF or CRLF) and marks code fences. */
export function scanLines(text: string): SourceLine[] {
  const tracker: FenceTracker = new FenceTracker();
  return text.split(/\r?\n/).map((lineText: string, index: number) => ({
    text: lineText,
    line: index + 1,
    ...tracker.step(lineText),
  }));
}

/** The code of a fenced block whose opening fence is at `openIndex`; runs to the end if unclosed. */
export function blockCode(lines: readonly SourceLine[], openIndex: number): string {
  const body: string[] = [];
  for (const source of lines.slice(openIndex + 1)) {
    if (source.fence !== 'body') {
      break;
    }
    body.push(source.text);
  }
  return body.join('\n');
}

/** The level of a Markdown heading outside a fence (`##` is 2), or `null` for any other line. */
export function headingLevel(source: SourceLine): number | null {
  if (source.fence !== 'none') {
    return null;
  }
  return /^(#{1,6})\s/.exec(source.text)?.[1]?.length ?? null;
}

/** A Markdown heading of exactly `level` (`##` for 2) outside a fence, or `null`. */
export function headingText(source: SourceLine, level: number): string | null {
  if (source.fence !== 'none') {
    return null;
  }
  const match: RegExpExecArray | null = /^(#{1,6})\s+(.*)$/.exec(source.text);
  return match?.[1]?.length === level ? (match[2] ?? '').trim() : null;
}

/** The text of a top-level list item (`- `, `* ` or `+ `) outside a fence, or `null`. */
export function listItemText(source: SourceLine): string | null {
  if (source.fence !== 'none') {
    return null;
  }
  return /^[-*+]\s+(.*)$/.exec(source.text)?.[1] ?? null;
}
