import {
  folderEventSchema,
  projectFileConflictSchema,
  projectFileContentSchema,
  projectFileListSchema,
  projectFolderResponseSchema,
  writeProjectFileResponseSchema,
} from '@nautink/contracts/project-files';
import { API_ROUTES } from '@nautink/contracts/routes';
import { errorResponseSchema } from '@nautink/contracts/server-info';
import { createSseStreamDecoder } from '@nautink/contracts/sse';

import type {
  FolderEvent,
  ProjectFileConflict,
  ProjectFileContent,
  ProjectFileList,
  ProjectFolderRequest,
  WriteProjectFileRequest,
  WriteProjectFileResponse,
} from '@nautink/contracts/project-files';
import type { ErrorResponse } from '@nautink/contracts/server-info';
import type { SseStreamDecoder } from '@nautink/contracts/sse';
import type { z } from 'zod';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const NOT_FOUND: number = 404;
const CONFLICT: number = 409;

const JSON_HEADERS: Readonly<Record<string, string>> = {
  'content-type': 'application/json',
  accept: 'application/json',
};

async function failureMessage(response: Response, route: string): Promise<string> {
  const fallback: string = `The server answered ${String(response.status)} for ${route}.`;
  try {
    const parsed: z.ZodSafeParseResult<ErrorResponse> = errorResponseSchema.safeParse(
      await response.json(),
    );
    return parsed.success ? parsed.data.error : fallback;
  } catch {
    return fallback;
  }
}

async function readJson<T>(response: Response, route: string, schema: z.ZodType<T>): Promise<T> {
  if (!response.ok) {
    throw new Error(await failureMessage(response, route));
  }
  return schema.parse(await response.json());
}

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

async function pumpEvents(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: FolderEvent) => void,
): Promise<void> {
  const reader: ReadableStreamDefaultReader<Uint8Array> = body.getReader();
  const text: TextDecoder = new TextDecoder();
  const frames: SseStreamDecoder<FolderEvent> = createSseStreamDecoder(folderEventSchema);
  for (;;) {
    const { done: isDone, value } = await reader.read();
    frames.push(isDone ? text.decode() : text.decode(value, { stream: true })).forEach(onEvent);
    if (isDone) {
      return;
    }
  }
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
  try {
    const response: Response = await fetchImpl(API_ROUTES.fileEvents, { signal });
    if (!response.ok || response.body === null) {
      throw new Error(await failureMessage(response, API_ROUTES.fileEvents));
    }
    await pumpEvents(response.body, onEvent);
  } catch (err) {
    if (!signal.aborted) {
      throw err;
    }
  }
}
