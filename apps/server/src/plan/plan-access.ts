import { AGENT_HEADERS, NOT_ALLOWED } from '@nautink/contracts/plan-events';
import { timingSafeEqual } from 'node:crypto';
import { stat } from 'node:fs/promises';
import path from 'node:path';

import { isLocalHost } from '../http/host-guard.ts';
import { BAD_REQUEST, FORBIDDEN, sendError } from '../http/http-errors.ts';
import { InvalidRepoDirError, resolveRepoDir } from '../repo/repo-dir.ts';

import type { PlanHub } from './plan-hub.ts';
import type { ProjectFolder } from '../folder/project-folder.ts';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

// Who may call the plan routes (ADR-006): the MCP wrapper, with the token from `server.json`, or the
// web app, a page this server serves. Anything else gets a 403.

/** The web app, or an agent through the MCP wrapper (with its working folder and its name). */
export type PlanCaller = { kind: 'browser' } | { kind: 'agent'; cwd: string; agent: string };

function hasToken(req: Request, token: string): boolean {
  const header: string = req.headers.authorization ?? '';
  const expected: Buffer = Buffer.from(`Bearer ${token}`);
  const given: Buffer = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function originHost(origin: string): string {
  try {
    return new URL(origin).host;
  } catch {
    return '';
  }
}

/**
 * A page of this server: the browser says `Sec-Fetch-Site: same-origin` on every request it sends
 * from the app (a page cannot set that header), or sends a local `Origin` (the Vite dev proxy).
 */
function isAppPage(req: Request): boolean {
  if (req.headers['sec-fetch-site'] === 'same-origin') {
    return true;
  }
  const origin: string | undefined = req.headers.origin;
  return origin !== undefined && isLocalHost(originHost(origin));
}

function headerText(req: Request, name: string): string {
  const value: string | string[] | undefined = req.headers[name];
  return typeof value === 'string' ? value : '';
}

/** The caller of a plan route, as `planAccess` found it. */
export function callerOf(res: Response): PlanCaller {
  return res.locals.caller as PlanCaller;
}

/** Lets in the MCP wrapper (token) and the web app; refuses anything else. */
export function planAccess(hub: PlanHub): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (hasToken(req, hub.token)) {
      const caller: PlanCaller = {
        kind: 'agent',
        cwd: headerText(req, AGENT_HEADERS.cwd),
        agent: headerText(req, AGENT_HEADERS.agent) || 'An agent',
      };
      Object.assign(res.locals, { caller });
      next();
    } else if (isAppPage(req)) {
      Object.assign(res.locals, { caller: { kind: 'browser' } satisfies PlanCaller });
      next();
    } else {
      sendError(res, FORBIDDEN, 'Only the Nautink app and its MCP server may use the plan routes.');
    }
  };
}

/** For routes only the user may call, from the web app: deciding proposals and repo trust. */
export function browserOnly(req: Request, res: Response, next: NextFunction): void {
  if (callerOf(res).kind === 'browser') {
    next();
    return;
  }
  sendError(
    res,
    FORBIDDEN,
    `Only the user can do this, in the Nautink app: ${req.method} ${req.path}`,
  );
}

async function isGitRoot(folder: string): Promise<boolean> {
  try {
    await stat(path.join(folder, '.git'));
    return true;
  } catch {
    return false;
  }
}

/** The git root at or above `cwd`, or `null`. */
async function gitRootOf(cwd: string): Promise<string | null> {
  for (let folder: string = cwd; ; folder = path.dirname(folder)) {
    if (await isGitRoot(folder)) {
      return folder;
    }
    if (path.dirname(folder) === folder) {
      return null;
    }
  }
}

/** The repo an agent works in: the git root of its folder, inside the home folder. */
export async function agentRepo(cwd: string, homeDir: string): Promise<string> {
  if (!path.isAbsolute(cwd)) {
    throw new InvalidRepoDirError(`The MCP server sent no working folder (got "${cwd}").`);
  }
  const root: string | null = await gitRootOf(cwd);
  if (root === null) {
    throw new InvalidRepoDirError(
      `${cwd} is not inside a git repository, so there is no repo to plan in.`,
    );
  }
  return resolveRepoDir(root, homeDir);
}

export interface TrustOptions {
  hub: PlanHub;
  projectFolder: ProjectFolder;
  homeDir: string;
}

/** True when the agent's repo is allowed (and is now the project folder); else answers the request. */
async function checkRepo(
  options: TrustOptions,
  caller: Extract<PlanCaller, { kind: 'agent' }>,
  res: Response,
): Promise<boolean> {
  const repo: string = await agentRepo(caller.cwd, options.homeDir);
  if (!options.hub.trust.isTrusted(repo)) {
    options.hub.trust.request(repo, caller.agent);
    const error: string = `The user has not allowed planning in ${repo} yet. Nautink is asking them now; try again once they answer.`;
    res.status(FORBIDDEN).json({ error, code: NOT_ALLOWED });
    return false;
  }
  if (options.projectFolder.get() !== repo) {
    options.projectFolder.set(repo);
  }
  return true;
}

/**
 * An agent may use the plan routes only in a repo the user allowed. The first call from a new repo
 * asks the user in the web app and answers `not_allowed`. Once allowed, the repo becomes the project
 * folder, so the app shows the plans the agent works on.
 */
export function requireTrustedRepo(options: TrustOptions): RequestHandler {
  return async (...[, res, next]: Parameters<RequestHandler>): Promise<void> => {
    const caller: PlanCaller = callerOf(res);
    try {
      if (caller.kind === 'browser' || (await checkRepo(options, caller, res))) {
        next();
      }
    } catch (err) {
      if (!(err instanceof InvalidRepoDirError)) {
        throw err;
      }
      sendError(res, BAD_REQUEST, err.message);
    }
  };
}
