import { group } from './parsed.ts';

/** The `title:` of a Mermaid front matter block at the top of `code`, or `null`. */
export function mermaidTitle(code: string): string | null {
  const lines: string[] = code.split(/\r?\n/);
  if (lines[0]?.trim() !== '---') {
    return null;
  }
  for (const text of lines.slice(1)) {
    if (text.trim() === '---') {
      return null;
    }
    const match: RegExpExecArray | null = /^title:\s*(.+)$/.exec(text.trim());
    if (match !== null) {
      return group(match, 1)
        .trim()
        .replace(/^(["'])(.*)\1$/, '$2');
    }
  }
  return null;
}
