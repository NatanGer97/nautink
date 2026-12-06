import { PROJECT_FILE_EXTENSIONS } from '@nautink/contracts/project-files';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { ProjectPathError, resolveInsideFolder } from './folder-paths.ts';

import type { ProjectFileContent, ProjectFileEntry } from '@nautink/contracts/project-files';
import type { Dirent, Stats } from 'node:fs';

/** Files over this size are not opened: a diagram file is small, and the text goes over JSON. */
export const MAX_PROJECT_FILE_BYTES: number = 2_097_152;

/** The most files a listing returns, so a huge folder cannot stall the server. */
export const MAX_LISTED_FILES: number = 2000;

/** The deepest folder a listing walks into. */
const MAX_LIST_DEPTH: number = 8;

/** Random bytes in a temporary file's name. */
const TEMP_NAME_BYTES: number = 6;

/** Folders a listing never walks into. */
const SKIPPED_FOLDERS: ReadonlySet<string> = new Set(['node_modules']);

/** A file that is not there. */
export class ProjectFileNotFoundError extends Error {
  override name: string = 'ProjectFileNotFoundError';
}

/** A write whose file changed on disk since the text it was made from. */
export class ProjectFileConflictError extends Error {
  override name: string = 'ProjectFileConflictError';
  readonly currentHash: string | null;

  constructor(message: string, currentHash: string | null) {
    super(message);
    this.currentHash = currentHash;
  }
}

/** The SHA-256 of a file's text, as hex. */
export function hashText(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** True for a name a listing shows: `.md` or `.mmd`. */
export function isProjectFileName(name: string): boolean {
  return PROJECT_FILE_EXTENSIONS.some((extension) => name.toLowerCase().endsWith(extension));
}

function isWalkableFolder(entry: Dirent): boolean {
  return entry.isDirectory() && !entry.name.startsWith('.') && !SKIPPED_FOLDERS.has(entry.name);
}

interface WalkState {
  root: string;
  files: ProjectFileEntry[];
}

async function addFile(state: WalkState, absolute: string): Promise<void> {
  const stats: Stats = await stat(absolute);
  const relative: string = path.relative(state.root, absolute).split(path.sep).join('/');
  state.files.push({ path: relative, size: stats.size, modifiedAt: Math.round(stats.mtimeMs) });
}

async function walk(state: WalkState, folder: string, depth: number): Promise<void> {
  const entries: Dirent[] = await readdir(folder, { withFileTypes: true });
  for (const entry of entries) {
    if (state.files.length >= MAX_LISTED_FILES) {
      return;
    }
    const absolute: string = path.join(folder, entry.name);
    if (entry.isFile() && isProjectFileName(entry.name)) {
      await addFile(state, absolute);
    } else if (depth < MAX_LIST_DEPTH && isWalkableFolder(entry)) {
      await walk(state, absolute, depth + 1);
    }
  }
}

/** Every `.md` and `.mmd` file in the folder, sorted by path. Hidden folders and symlinks are skipped. */
export async function listProjectFiles(root: string): Promise<ProjectFileEntry[]> {
  const state: WalkState = { root, files: [] };
  await walk(state, root, 0);
  return state.files.sort((a, b) => a.path.localeCompare(b.path));
}

async function readTextOrNull(absolute: string): Promise<string | null> {
  let stats: Stats;
  try {
    stats = await stat(absolute);
  } catch {
    return null;
  }
  if (!stats.isFile()) {
    throw new ProjectPathError(`Not a file: ${absolute}`);
  }
  if (stats.size > MAX_PROJECT_FILE_BYTES) {
    throw new ProjectPathError(`File is too large to open (over 2 MB): ${absolute}`);
  }
  return readFile(absolute, 'utf8');
}

/** A file's text and hash. Throws `ProjectFileNotFoundError` when it is not there. */
export async function readProjectFile(
  root: string,
  relativePath: string,
): Promise<ProjectFileContent> {
  const text: string | null = await readTextOrNull(await resolveInsideFolder(root, relativePath));
  if (text === null) {
    throw new ProjectFileNotFoundError(`File not found: ${relativePath}`);
  }
  return { path: relativePath, text, hash: hashText(text) };
}

export interface ProjectFileWrite {
  root: string;
  path: string;
  text: string;
  baseHash: string | null;
}

function checkBase(write: ProjectFileWrite, current: string | null): void {
  const currentHash: string | null = current === null ? null : hashText(current);
  if (currentHash === write.baseHash) {
    return;
  }
  const what: string = currentHash === null ? 'was deleted' : 'changed on disk';
  throw new ProjectFileConflictError(`${write.path} ${what} since you opened it.`, currentHash);
}

/**
 * Writes a file if it still holds the text the change was made from (`baseHash`; `null` for a new
 * file), through a temporary file and a rename so a reader never sees half a file.
 */
export async function writeProjectFile(write: ProjectFileWrite): Promise<string> {
  const absolute: string = await resolveInsideFolder(write.root, write.path);
  checkBase(write, await readTextOrNull(absolute));
  await mkdir(path.dirname(absolute), { recursive: true });
  const temporary: string = `${absolute}.${randomBytes(TEMP_NAME_BYTES).toString('hex')}.tmp`;
  await writeFile(temporary, write.text, 'utf8');
  await rename(temporary, absolute);
  return hashText(write.text);
}
