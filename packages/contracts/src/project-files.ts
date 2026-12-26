import { z } from 'zod';

// The project folder of ADR-004: a folder in a repository whose `.md` and `.mmd` files Nautink
// opens as diagrams. Paths on the wire are relative to the folder, with `/` separators.

/** The file types a project folder lists. */
export const PROJECT_FILE_EXTENSIONS: readonly string[] = ['.md', '.mmd'];

/** The longest relative path the server accepts. */
export const MAX_PROJECT_PATH_LENGTH: number = 512;

function hasProjectExtension(value: string): boolean {
  return PROJECT_FILE_EXTENSIONS.some((extension) => value.toLowerCase().endsWith(extension));
}

function isSafeRelativePath(value: string): boolean {
  if (value.startsWith('/') || value.includes('\\') || value.includes('\0')) {
    return false;
  }
  return value.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
}

/** A file's path inside the project folder: relative, no `..`, ending in `.md` or `.mmd`. */
export const projectPathSchema: z.ZodType<string> = z
  .string()
  .min(1)
  .max(MAX_PROJECT_PATH_LENGTH)
  .refine(isSafeRelativePath, { message: 'Use a path relative to the project folder, without ..' })
  .refine(hasProjectExtension, { message: 'Only .md and .mmd files can be opened' });

/** `GET /api/folder` and `POST /api/folder`: the project folder, or `null` when none is chosen. */
export interface ProjectFolderResponse {
  folder: string | null;
}

export const projectFolderResponseSchema: z.ZodType<ProjectFolderResponse> = z.object({
  folder: z.string().nullable(),
});

/** `POST /api/folder`: choose the project folder, or `null` to go back to browser storage. */
export interface ProjectFolderRequest {
  path: string | null;
}

export const projectFolderRequestSchema: z.ZodType<ProjectFolderRequest> = z.object({
  path: z.string().trim().min(1).nullable(),
});

/** One file in the project folder. */
export interface ProjectFileEntry {
  path: string;
  size: number;
  modifiedAt: number;
}

/** `GET /api/files`: every `.md` and `.mmd` file in the project folder, sorted by path. */
export interface ProjectFileList {
  folder: string;
  files: ProjectFileEntry[];
}

export const projectFileListSchema: z.ZodType<ProjectFileList> = z.object({
  folder: z.string(),
  files: z.array(z.object({ path: z.string(), size: z.number(), modifiedAt: z.number() })),
});

/** `GET /api/files/content?path=…`: a file's text and the hash a later write must name. */
export interface ProjectFileContent {
  path: string;
  text: string;
  hash: string;
}

export const projectFileContentSchema: z.ZodType<ProjectFileContent> = z.object({
  path: z.string(),
  text: z.string(),
  hash: z.string(),
});

/**
 * `PUT /api/files/content`: write a file. `baseHash` is the hash of the text the change was made
 * from, or `null` for a new file. A file that changed since (or exists, for `null`) is a 409.
 */
export interface WriteProjectFileRequest {
  path: string;
  text: string;
  baseHash: string | null;
}

export const writeProjectFileRequestSchema: z.ZodType<WriteProjectFileRequest> = z.object({
  path: projectPathSchema,
  text: z.string(),
  baseHash: z.string().nullable(),
});

/** The answer to a successful write: the file's new hash. */
export interface WriteProjectFileResponse {
  path: string;
  hash: string;
}

export const writeProjectFileResponseSchema: z.ZodType<WriteProjectFileResponse> = z.object({
  path: z.string(),
  hash: z.string(),
});

/** The 409 body of a write whose file changed on disk: the hash it has now, `null` if deleted. */
export interface ProjectFileConflict {
  error: string;
  path: string;
  currentHash: string | null;
}

export const projectFileConflictSchema: z.ZodType<ProjectFileConflict> = z.object({
  error: z.string(),
  path: z.string(),
  currentHash: z.string().nullable(),
});

/**
 * What `GET /api/files/events` streams: a file changed, appeared or went away (`change`), or the
 * project folder itself changed (`folder`).
 */
export type FolderEvent =
  { type: 'change'; path: string } | { type: 'folder'; folder: string | null };

export const folderEventSchema: z.ZodType<FolderEvent> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('change'), path: z.string() }),
  z.object({ type: z.literal('folder'), folder: z.string().nullable() }),
]);
