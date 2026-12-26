// Plan text moves when it is handed off: into `docs/plans/<slug>.md`, a prompt read at the repo root,
// or a GitHub issue. Its relative links were written from the plan folder, so they are rewritten to
// point at the same files from where the text lands. Code blocks and code spans are left as written.

/** Thrown when a relative link in plan text points outside the repo. */
export class MarkdownLinkError extends Error {
  override name: string = 'MarkdownLinkError';
}

const SCHEME: RegExp = /^[a-z][a-z0-9+.-]*:/i;
const INLINE_LINK: RegExp = /(\]\(\s*<?)([^\s()<>]+)/g;
const REFERENCE_LINK: RegExp = /^(\s{0,3}\[[^\]]+\]:\s*<?)([^\s<>]+)/;
const FENCE: RegExp = /^\s{0,3}(`{3,}|~{3,})/;
const CODE_SPAN: RegExp = /(`+[^`]*`+)/;

function segmentsOf(folder: string): string[] {
  return folder.split('/').filter((part: string) => part !== '' && part !== '.');
}

/** The repo path of `target`, a link written in `from`. */
function resolvePath(from: string, target: string): string[] {
  const out: string[] = segmentsOf(from);
  target.split('/').forEach((part: string) => {
    if (part === '..') {
      if (out.length === 0) {
        throw new MarkdownLinkError(`The link ${target} in ${from} points outside the repo.`);
      }
      out.pop();
    } else if (part !== '' && part !== '.') {
      out.push(part);
    }
  });
  return out;
}

/** `path` (repo segments) as seen from `to`: a folder, or a URL the repo path is appended to. */
function pathFrom(to: string, path: string[]): string {
  if (SCHEME.test(to)) {
    return `${to}${path.join('/')}`;
  }
  const base: string[] = segmentsOf(to);
  let shared: number = 0;
  while (shared < base.length && shared < path.length && base[shared] === path[shared]) {
    shared += 1;
  }
  const parts: string[] = [...base.slice(shared).map(() => '..'), ...path.slice(shared)];
  return parts.join('/') || (to === '' ? '' : '.');
}

function isRelative(target: string): boolean {
  return !SCHEME.test(target) && !target.startsWith('#') && !target.startsWith('/');
}

function moveTarget(target: string, ...[from, to]: [string, string]): string {
  const cut: number = target.search(/[?#]/);
  const path: string = cut < 0 ? target : target.slice(0, cut);
  if (path === '' || !isRelative(target)) {
    return target;
  }
  const moved: string = pathFrom(to, resolvePath(from, path));
  const slash: string = path.endsWith('/') || path === '.' ? '/' : '';
  return `${moved}${slash}${cut < 0 ? '' : target.slice(cut)}`;
}

function relinkText(text: string, move: (target: string) => string): string {
  return text
    .split(CODE_SPAN)
    .map((part: string) =>
      CODE_SPAN.test(part)
        ? part
        : part.replace(
            INLINE_LINK,
            (...[, before, target]: string[]) => `${String(before)}${move(String(target))}`,
          ),
    )
    .join('');
}

function relinkLine(line: string, move: (target: string) => string): string {
  const reference: RegExpExecArray | null = REFERENCE_LINK.exec(line);
  if (reference === null) {
    return relinkText(line, move);
  }
  const [whole, before, target] = reference as unknown as [string, string, string];
  return `${before}${move(target)}${line.slice(whole.length)}`;
}

/**
 * `markdown`, written in the repo folder `from`, with its relative links rewritten to work from `to`:
 * another repo folder (`''` for the repo root), or a URL base such as
 * `https://github.com/acme/app/blob/HEAD/`.
 */
export function relinkMarkdown(markdown: string, from: string, to: string): string {
  const move = (target: string): string => moveTarget(target, from, to);
  let fence: string | null = null;
  return markdown
    .split('\n')
    .map((line: string) => {
      const marker: string | undefined = FENCE.exec(line)?.[1];
      if (marker !== undefined && (fence === null || isClosing(marker, fence))) {
        fence = fence === null ? marker : null;
        return line;
      }
      return fence === null ? relinkLine(line, move) : line;
    })
    .join('\n');
}

function isClosing(marker: string, fence: string): boolean {
  return marker.startsWith(fence.charAt(0)) && marker.length >= fence.length;
}
