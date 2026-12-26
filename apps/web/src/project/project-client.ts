import {
  folderEventSchema,
  projectFileConflictSchema,
  projectFileContentSchema,
  projectFileListSchema,
  projectFolderResponseSchema,
  writeProjectFileResponseSchema,
} from '@nautink/contracts/project-files';
import { API_ROUTES } from '@nautink/contracts/routes';

import { JSON_HEADERS, readJson } from '../lib/api-json.ts';
import { followSse } from '../lib/follow-sse.ts';

import type { FetchLike } from '../lib/api-json.ts';
import type {
  FolderEvent,
  ProjectFileConflict,
  ProjectFileContent,
  ProjectFileList,
  ProjectFolderRequest,
  WriteProjectFileRequest,
  WriteProjectFileResponse,
} from '@nautink/contracts/project-files';

const NOT_FOUND: number = 404;
const CONFLICT: number = 409;

/** The project folder (`GET /api/folder`), or `null` when none is chosen. */
export async function fetchProjectFolder(fetchImpl: FetchLike = fetch): Promise<string | null> {
  const response: Response = await fetchImpl(API_ROUTES.folder, { headers: JSON_HEADERS });
  return (await readJson(response, API_ROUTES.folder, projectFolderResponseSchema)).folder;
}

/** Chooses the project folder, or `null` for none. Returns the folder the server resolved. */
export async function saveProjectFolder(
  path: string | null,
  fetchImpl: FetchLike = fetch,
): Promise<string | null> {
  const trimmed: string | null = path === null ? null : path.trim();
  if (trimmed === '') {
    throw new Error('Enter the path of a folder.');
  }
  const body: ProjectFolderRequest = { path: trimmed };
  const response: Response = await fetchImpl(API_ROUTES.folder, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  });
  return (await readJson(response, API_ROUTES.folder, projectFolderResponseSchema)).folder;
}

/** The `.md` and `.mmd` files of the project folder. */
export async function listProjectFiles(fetchImpl: FetchLike = fetch): Promise<ProjectFileList> {
  const response: Response = await fetchImpl(API_ROUTES.files, { headers: JSON_HEADERS });
  return readJson(response, API_ROUTES.files, projectFileListSchema);
}

/** A file's text and hash, or `null` when the file is not there. */
export async function readProjectFile(
  path: string,
  fetchImpl: FetchLike = fetch,
): Promise<ProjectFileContent | null> {
  const url: string = `${API_ROUTES.fileContent}?path=${encodeURIComponent(path)}`;
  const response: Response = await fetchImpl(url, { headers: JSON_HEADERS });
  if (response.status === NOT_FOUND) {
    return null;
  }
  return readJson(response, API_ROUTES.fileContent, projectFileContentSchema);
}

/** A write either lands (`written`, with the new hash) or the file changed on disk (`conflict`). */
export type WriteOutcome =
  { kind: 'written'; hash: string } | { kind: 'conflict'; currentHash: string | null };

/** Writes a file if it still has the text `baseHash` names. */
export async function writeProjectFile(
  request: WriteProjectFileRequest,
  fetchImpl: FetchLike = fetch,
): Promise<WriteOutcome> {
  const response: Response = await fetchImpl(API_ROUTES.fileContent, {
    method: 'PUT',
    headers: JSON_HEADERS,
    body: JSON.stringify(request),
  });
  if (response.status === CONFLICT) {
    const conflict: ProjectFileConflict = projectFileConflictSchema.parse(await response.json());
    return { kind: 'conflict', currentHash: conflict.currentHash };
  }
  const written: WriteProjectFileResponse = await readJson(
    response,
    API_ROUTES.fileContent,
    writeProjectFileResponseSchema,
  );
  return { kind: 'written', hash: written.hash };
}

/**
 * Follows `GET /api/files/events` until `signal` aborts or the stream ends. Throws on a failed
 * request; an abort ends it quietly.
 */
export async function followFolderEvents(
  signal: AbortSignal,
  onEvent: (event: FolderEvent) => void,
  fetchImpl: FetchLike = fetch,
): Promise<void> {
  await followSse(
    { route: API_ROUTES.fileEvents, schema: folderEventSchema, signal, onEvent },
    fetchImpl,
  );
}
