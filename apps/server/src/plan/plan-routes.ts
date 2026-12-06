import {
  createPlanRequestSchema,
  diagramCheckRequestSchema,
  trustDecisionSchema,
} from '@nautink/contracts/plan-events';
import { API_ROUTES } from '@nautink/contracts/routes';
import { encodeSseEvent } from '@nautink/contracts/sse';
import { PlanOperationError } from '@nautink/plan-core/apply-operations';
import { PlanFormatError } from '@nautink/plan-core/errors';
import { readPlan } from '@nautink/plan-core/read-plan';
import { Router } from 'express';

import { checkDiagram } from './diagram-check.ts';
import { browserOnly, planAccess, requireTrustedRepo } from './plan-access.ts';
import { PlanNotFoundError, listPlans, readPlanFolder } from './plan-files.ts';
import {
  PlanHasErrorsError,
  decisionHandler,
  getProposalHandler,
  listProposalsHandler,
  proposeHandler,
} from './plan-proposal-routes.ts';
import { PlanExistsError, createPlanFolder } from './plan-writes.ts';
import { ProjectPathError } from '../folder/folder-paths.ts';
import { NoFolderError } from '../folder/project-folder.ts';
import { BAD_REQUEST, NOT_FOUND, describeIssues, sendError } from '../http/http-errors.ts';
import { InvalidRepoDirError, resolveRepoDir } from '../repo/repo-dir.ts';

import type { PlanHub } from './plan-hub.ts';
import type { PlanHandler } from './plan-proposal-routes.ts';
import type { ProjectFolder } from '../folder/project-folder.ts';
import type { PlanListResponse, PlanReadResponse } from '@nautink/contracts/plan-api';
import type {
  CreatePlanRequest,
  DiagramCheckRequest,
  OpenPlanResponse,
  PlanEvent,
  TrustDecision,
} from '@nautink/contracts/plan-events';
import type { Request, RequestHandler, Response } from 'express';
import type { z } from 'zod';

// The plan routes (PRD-plan-canvas §11, ADR-006): read plans, start one, propose changes and decide
// them, check a diagram, and stream plan events to the web app.

const CREATED: number = 201;
const CONFLICT: number = 409;
/** A plan whose `plan.md` cannot be read at all (PlanFormatError). */
const UNPROCESSABLE: number = 422;
const OK: number = 200;

export interface PlanRoutesOptions {
  projectFolder: ProjectFolder;
  homeDir: string;
  hub: PlanHub;
}

function isBadRequest(err: unknown): err is Error {
  return [
    NoFolderError,
    ProjectPathError,
    PlanOperationError,
    InvalidRepoDirError,
    RangeError,
  ].some((type: new (...args: never[]) => Error) => err instanceof type);
}

/** Turns the plan errors into their HTTP answers; anything else is a real fault and rethrown. */
function sendPlanError(res: Response, err: unknown): void {
  if (isBadRequest(err)) {
    sendError(res, BAD_REQUEST, err.message);
  } else if (err instanceof PlanNotFoundError) {
    sendError(res, NOT_FOUND, err.message);
  } else if (err instanceof PlanExistsError || err instanceof PlanHasErrorsError) {
    sendError(res, CONFLICT, err.message);
  } else if (err instanceof PlanFormatError) {
    sendError(res, UNPROCESSABLE, err.message);
  } else {
    throw err;
  }
}

function handled(handler: PlanHandler): RequestHandler {
  return async (req: Request, res: Response): Promise<void> => {
    try {
      await handler(req, res);
    } catch (err) {
      sendPlanError(res, err);
    }
  };
}

/** Parses the body with `schema`, or answers 400 and returns `null`. */
function bodyOf<T>(req: Request, res: Response, schema: z.ZodType<T>): T | null {
  const parsed: z.ZodSafeParseResult<T> = schema.safeParse(req.body);
  if (!parsed.success) {
    sendError(res, BAD_REQUEST, describeIssues(parsed.error));
    return null;
  }
  return parsed.data;
}

function listHandler(options: PlanRoutesOptions): PlanHandler {
  return async (...[, res]: Parameters<PlanHandler>): Promise<void> => {
    const folder: string = options.projectFolder.require();
    const body: PlanListResponse = { folder, plans: await listPlans(folder) };
    res.json(body);
  };
}

function readHandler(options: PlanRoutesOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const slug: string = String(req.params.slug);
    const files: Map<string, string> = await readPlanFolder(options.projectFolder.require(), slug);
    const body: PlanReadResponse = readPlan(slug, files);
    res.json(body);
  };
}

function createHandler(options: PlanRoutesOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const request: CreatePlanRequest | null = bodyOf(req, res, createPlanRequestSchema);
    if (request !== null) {
      await createPlanFolder(options.projectFolder.require(), request);
      res.status(CREATED).json({ slug: request.slug });
    }
  };
}

/** Shows a plan in every open tab of the app; the wrapper opens a browser when there is none. */
function openHandler(options: PlanRoutesOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const slug: string = String(req.params.slug);
    await readPlanFolder(options.projectFolder.require(), slug);
    options.hub.events.emit({ type: 'open-plan', slug });
    const body: OpenPlanResponse = {
      url: `http://${req.headers.host ?? ''}/`,
      viewers: options.hub.events.viewers,
    };
    res.json(body);
  };
}

function trustHandler(options: PlanRoutesOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const decision: TrustDecision | null = bodyOf(req, res, trustDecisionSchema);
    if (decision === null) {
      return;
    }
    const repo: string = decision.isAllowed
      ? await resolveRepoDir(decision.repo, options.homeDir)
      : decision.repo;
    options.hub.trust.decide(repo, decision.isAllowed);
    if (decision.isAllowed) {
      options.projectFolder.set(repo);
    }
    res.json(options.hub.trust.state());
  };
}

function checkHandler(): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const request: DiagramCheckRequest | null = bodyOf(req, res, diagramCheckRequestSchema);
    if (request !== null) {
      res.json(await checkDiagram(request.code));
    }
  };
}

const SSE_HEADERS: Readonly<Record<string, string>> = {
  'Content-Type': 'text/event-stream',
  'Cache-Control': 'no-cache',
  Connection: 'keep-alive',
};

/** `GET /api/plans/events`: an SSE stream of plan events until the tab goes away. */
function streamEvents(options: PlanRoutesOptions): RequestHandler {
  return (req: Request, res: Response): void => {
    res.writeHead(OK, SSE_HEADERS);
    res.flushHeaders();
    const unsubscribe: () => void = options.hub.events.subscribe((event: PlanEvent) => {
      res.write(encodeSseEvent(event));
    });
    req.on('close', unsubscribe);
  };
}

function addUserRoutes(router: Router, options: PlanRoutesOptions): void {
  router.get(API_ROUTES.planEvents, browserOnly, streamEvents(options));
  router.get(API_ROUTES.planTrust, browserOnly, (...[, res]: Parameters<RequestHandler>) => {
    res.json(options.hub.trust.state());
  });
  router.post(API_ROUTES.planTrust, browserOnly, handled(trustHandler(options)));
}

function addPlanRoutes(router: Router, options: PlanRoutesOptions): void {
  const one: string = `${API_ROUTES.plans}/:slug`;
  router.use([API_ROUTES.plans, API_ROUTES.diagramCheck], requireTrustedRepo(options));
  router.post(API_ROUTES.diagramCheck, handled(checkHandler()));
  router.get(API_ROUTES.plans, handled(listHandler(options)));
  router.post(API_ROUTES.plans, handled(createHandler(options)));
  router.get(one, handled(readHandler(options)));
  router.post(`${one}/open`, handled(openHandler(options)));
  router.get(`${one}/proposals`, handled(listProposalsHandler(options)));
  router.post(`${one}/proposals`, handled(proposeHandler(options)));
  router.get(`${one}/proposals/:id`, handled(getProposalHandler(options)));
  router.post(`${one}/proposals/:id/decision`, browserOnly, handled(decisionHandler(options)));
}

/** The plan routes. The web app and the MCP wrapper may call them, nothing else (ADR-006). */
export function createPlanRouter(options: PlanRoutesOptions): Router {
  const router: Router = Router();
  router.use([API_ROUTES.plans, API_ROUTES.diagramCheck], planAccess(options.hub));
  addUserRoutes(router, options);
  addPlanRoutes(router, options);
  return router;
}
