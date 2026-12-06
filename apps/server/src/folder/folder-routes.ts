import {
  projectFolderRequestSchema,
  projectPathSchema,
  writeProjectFileRequestSchema,
} from '@nautink/contracts/project-files';
import { API_ROUTES } from '@nautink/contracts/routes';
import { encodeSseEvent } from '@nautink/contracts/sse';
import { Router } from 'express';

import {
  ProjectFileConflictError,
  ProjectFileNotFoundError,
  listProjectFiles,
  readProjectFile,
  writeProjectFile,
} from './folder-files.ts';
import { ProjectPathError } from './folder-paths.ts';
import { BAD_REQUEST, NOT_FOUND, describeIssues, sendError } from '../http/http-errors.ts';
import { guardSameOrigin } from '../http/same-origin-guard.ts';
import { InvalidRepoDirError, resolveRepoDir } from '../repo/repo-dir.ts';

import type { ProjectFileWrite } from './folder-files.ts';
import type { ProjectFolder } from './project-folder.ts';
import type {
  FolderEvent,
  ProjectFileConflict,
  ProjectFileList,
  ProjectFolderRequest,
  ProjectFolderResponse,
  WriteProjectFileRequest,
  WriteProjectFileResponse,
} from '@nautink/contracts/project-files';
import type { Request, RequestHandler, Response } from 'express';
import type { z } from 'zod';

export interface FolderRoutesOptions {
  projectFolder: ProjectFolder;
  homeDir: string;
}

const OK: number = 200;
const CONFLICT: number = 409;

const SSE_HEADERS: Readonly<Record<string, string>> = {
  'Content-Type': 'text/event-stream',
  'Cache-Control': 'no-cache',
  Connection: 'keep-alive',
};

/** Thrown when a file route runs with no project folder chosen. */
class NoFolderError extends Error {
  override name: string = 'NoFolderError';
}

function requireFolder(options: FolderRoutesOptions): string {
  const folder: string | null = options.projectFolder.get();
  if (folder === null) {
    throw new NoFolderError('No project folder is chosen.');
  }
  return folder;
}

function sendConflict(res: Response, path: string, err: ProjectFileConflictError): void {
  const body: ProjectFileConflict = { error: err.message, path, currentHash: err.currentHash };
  res.status(CONFLICT).json(body);
}

function isBadRequest(err: unknown): err is Error {
  return (
    err instanceof ProjectPathError ||
    err instanceof InvalidRepoDirError ||
    err instanceof NoFolderError
  );
}

/** Turns the folder errors into their HTTP answers; anything else is a real fault and rethrown. */
function sendFolderError(res: Response, err: unknown): void {
  if (isBadRequest(err)) {
    sendError(res, BAD_REQUEST, err.message);
  } else if (err instanceof ProjectFileNotFoundError) {
    sendError(res, NOT_FOUND, err.message);
  } else {
    throw err;
  }
}

type FolderHandler = (req: Request, res: Response) => Promise<void>;

function handled(handler: FolderHandler): RequestHandler {
  return async (req: Request, res: Response): Promise<void> => {
    try {
      await handler(req, res);
    } catch (err) {
      sendFolderError(res, err);
    }
  };
}

function chooseFolder(options: FolderRoutesOptions): FolderHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const parsed: z.ZodSafeParseResult<ProjectFolderRequest> = projectFolderRequestSchema.safeParse(
      req.body,
    );
    if (!parsed.success) {
      sendError(res, BAD_REQUEST, describeIssues(parsed.error));
      return;
    }
    const { path } = parsed.data;
    options.projectFolder.set(path === null ? null : await resolveRepoDir(path, options.homeDir));
    const body: ProjectFolderResponse = { folder: options.projectFolder.get() };
    res.json(body);
  };
}

function listFiles(options: FolderRoutesOptions): FolderHandler {
  return async (...[, res]: Parameters<FolderHandler>): Promise<void> => {
    const folder: string = requireFolder(options);
    const body: ProjectFileList = { folder, files: await listProjectFiles(folder) };
    res.json(body);
  };
}

function readFile(options: FolderRoutesOptions): FolderHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const parsed: z.ZodSafeParseResult<string> = projectPathSchema.safeParse(req.query.path);
    if (!parsed.success) {
      sendError(res, BAD_REQUEST, `Invalid path: ${parsed.error.issues[0]?.message ?? ''}`);
      return;
    }
    res.json(await readProjectFile(requireFolder(options), parsed.data));
  };
}

function writeFile(options: FolderRoutesOptions): FolderHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const parsed: z.ZodSafeParseResult<WriteProjectFileRequest> =
      writeProjectFileRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, BAD_REQUEST, describeIssues(parsed.error));
      return;
    }
    await writeOrConflict(res, { root: requireFolder(options), ...parsed.data });
  };
}

/** Writes the file, or answers 409 when it changed on disk. Other errors go to the caller. */
async function writeOrConflict(res: Response, write: ProjectFileWrite): Promise<void> {
  try {
    const body: WriteProjectFileResponse = {
      path: write.path,
      hash: await writeProjectFile(write),
    };
    res.json(body);
  } catch (err) {
    if (!(err instanceof ProjectFileConflictError)) {
      throw err;
    }
    sendConflict(res, write.path, err);
  }
}

/** `GET /api/files/events`: an SSE stream of folder events until the client goes away. */
function streamEvents(options: FolderRoutesOptions): RequestHandler {
  return (req: Request, res: Response): void => {
    res.writeHead(OK, SSE_HEADERS);
    res.flushHeaders();
    const unsubscribe: () => void = options.projectFolder.subscribe((event: FolderEvent) => {
      res.write(encodeSseEvent(event));
    });
    req.on('close', unsubscribe);
  };
}

/** The project folder routes of ADR-004: choose it, list, read, write, and watch its files. */
export function createFolderRouter(options: FolderRoutesOptions): Router {
  const router: Router = Router();
  router.use([API_ROUTES.folder, API_ROUTES.files], guardSameOrigin);
  router.get(API_ROUTES.folder, (...[, res]: Parameters<RequestHandler>) => {
    const body: ProjectFolderResponse = { folder: options.projectFolder.get() };
    res.json(body);
  });
  router.post(API_ROUTES.folder, handled(chooseFolder(options)));
  router.get(API_ROUTES.files, handled(listFiles(options)));
  router.get(API_ROUTES.fileContent, handled(readFile(options)));
  router.put(API_ROUTES.fileContent, handled(writeFile(options)));
  router.get(API_ROUTES.fileEvents, streamEvents(options));
  return router;
}
