import { lstat, realpath } from 'node:fs/promises';
import path from 'node:path';

import { isStrictlyInside } from '../repo/repo-dir.ts';

import type { Stats } from 'node:fs';

/** A path the project folder refuses: outside the folder, or a symlink. The message names it. */
export class ProjectPathError extends Error {
  override name: string = 'ProjectPathError';
}

async function statOrNull(target: string): Promise<Stats | null> {
  try {
    return await lstat(target);
  } catch {
    return null;
  }
}

/** The deepest folder on the way to `target` that exists, symlinks resolved. */
async function realExistingAncestor(target: string, root: string): Promise<string> {
  let current: string = path.dirname(target);
  while (current !== root && (await statOrNull(current)) === null) {
    current = path.dirname(current);
  }
  return realpath(current);
}

function isInsideOrSame(child: string, parent: string): boolean {
  return child === parent || isStrictlyInside(child, parent);
}

/**
 * The absolute path of `relativePath` inside `root` (ADR-004): it must stay inside the folder once
 * every symlinked folder on the way is resolved, and must not itself be a symlink. `root` is real.
 */
export async function resolveInsideFolder(root: string, relativePath: string): Promise<string> {
  const target: string = path.resolve(root, ...relativePath.split('/'));
  if (!isStrictlyInside(target, root)) {
    throw new ProjectPathError(`Path is outside the project folder: ${relativePath}`);
  }
  const ancestor: string = await realExistingAncestor(target, root);
  if (!isInsideOrSame(ancestor, root)) {
    throw new ProjectPathError(`Path leads outside the project folder: ${relativePath}`);
  }
  const stats: Stats | null = await statOrNull(target);
  if (stats?.isSymbolicLink() === true) {
    throw new ProjectPathError(`Symlinks are not opened: ${relativePath}`);
  }
  return target;
}
