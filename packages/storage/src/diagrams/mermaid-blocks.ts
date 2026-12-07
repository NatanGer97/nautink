// Mermaid blocks inside a Markdown file, found and replaced in place (ADR-004): everything around
// the block, line endings included, stays byte for byte.

/** One ```mermaid (or ~~~mermaid) block: its code and where that code sits in the text. */
export interface MermaidBlock {
  index: number;
  /** The code with `\n` line endings and no final line break. */
  code: string;
  /** Offset of the first code character, just after the opening fence's line break. */
  start: number;
  /** Offset where the closing fence line starts. */
  end: number;
}

/** A block index the text does not have. */
export class MermaidBlockNotFoundError extends Error {
  override name: string = 'MermaidBlockNotFoundError';
}

const OPENING_FENCE_RE: RegExp = /^ {0,3}(`{3,}|~{3,})[ \t]*mermaid(?:[ \t][^\n]*)?$/i;

interface Line {
  text: string;
  start: number;
  /** Offset just after the line break, or the text's length for the last line. */
  next: number;
}

function splitLines(text: string): Line[] {
  const lines: Line[] = [];
  let start: number = 0;
  while (start < text.length) {
    const breakAt: number = text.indexOf('\n', start);
    const next: number = breakAt === -1 ? text.length : breakAt + 1;
    const end: number = breakAt === -1 ? text.length : breakAt;
    lines.push({ text: text.slice(start, end).replace(/\r$/, ''), start, next });
    start = next;
  }
  return lines;
}

function isClosingFence(line: string, fence: string): boolean {
  const trimmed: string = line.trim();
  const fenceChar: string = fence.charAt(0);
  return trimmed.length >= fence.length && trimmed === fenceChar.repeat(trimmed.length);
}

function codeBetween(text: string, start: number, end: number): string {
  return text.slice(start, end).replace(/\r\n/g, '\n').replace(/\n$/, '');
}

function closingLine(lines: readonly Line[], from: number, fence: string): number {
  const at: number = lines.findIndex(
    (line, index) => index > from && isClosingFence(line.text, fence),
  );
  return at === -1 ? lines.length : at;
}

/** Every Mermaid block in the text, in order. An unclosed block runs to the end, as in CommonMark. */
export function findMermaidBlocks(text: string): MermaidBlock[] {
  const lines: Line[] = splitLines(text);
  const blocks: MermaidBlock[] = [];
  for (let at: number = 0; at < lines.length; at += 1) {
    const fence: string | undefined = OPENING_FENCE_RE.exec(lines[at]?.text ?? '')?.[1];
    if (fence === undefined) {
      continue;
    }
    const close: number = closingLine(lines, at, fence);
    const start: number = lines[at]?.next ?? text.length;
    const end: number = lines[close]?.start ?? text.length;
    blocks.push({ index: blocks.length, code: codeBetween(text, start, end), start, end });
    at = close;
  }
  return blocks;
}

function lineBreakOf(text: string): string {
  return text.includes('\r\n') ? '\r\n' : '\n';
}

/**
 * The text with block `index` holding `code` instead. The code is written with the file's own line
 * break and ends with one; nothing outside the block changes. Throws for a block that is not there.
 */
export function replaceMermaidBlock(text: string, index: number, code: string): string {
  const block: MermaidBlock | undefined = findMermaidBlocks(text)[index];
  if (block === undefined) {
    throw new MermaidBlockNotFoundError(`The file has no Mermaid block ${String(index + 1)}.`);
  }
  const lineBreak: string = lineBreakOf(text);
  const body: string = code.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n').join(lineBreak);
  const isAtEnd: boolean = block.end === text.length && !text.endsWith('\n');
  const isFenceLast: boolean = block.start === text.length && !text.endsWith('\n');
  const head: string = isFenceLast && body !== '' ? lineBreak : '';
  const tail: string = isAtEnd || body === '' ? '' : lineBreak;
  return `${text.slice(0, block.start)}${head}${body}${tail}${text.slice(block.end)}`;
}
