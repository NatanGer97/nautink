import {
  createPlanRequestSchema,
  diagramCheckRequestSchema,
  trustDecisionSchema,
} from '@nautink/contracts/plan-events';
import { API_ROUTES } from '@nautink/contracts/routes';
import { encodeSseEvent } from '@nautink/contracts/sse';
import { DecisionError } from '@nautink/plan-core/adr';
import { PlanOperationError } from '@nautink/plan-core/apply-operations';
import { PlanFormatError } from '@nautink/plan-core/errors';
import { HandoffError } from '@nautink/plan-core/handoff';
import { MarkdownLinkError } from '@nautink/plan-core/markdown-links';
import { readPlan } from '@nautink/plan-core/read-plan';
import { Router } from 'express';

import { checkDiagram } from './diagram-check.ts';
import { GitHubCliError } from './github-cli.ts';
import { browserOnly, planAccess, requireTrustedRepo } from './plan-access.ts';
import { inboxHandler, sendMessageHandler } from './plan-channel-routes.ts';
import { decisionsHandler } from './plan-decision-routes.ts';
import { PlanNotFoundError, listPlans, readPlanFolder } from './plan-files.ts';
import {
  askHandoffHandler,
  getHandoffAskHandler,
  handoffHandler,
  previewHandler,
} from './plan-handoff-routes.ts';
import {
  decisionHandler,
  getProposalHandler,
  listProposalsHandler,
  proposeHandler,
} from './plan-proposal-routes.ts';
import {
  answerHandler,
  askHandler,
  getQuestionHandler,
  listQuestionsHandler,
} from './plan-question-routes.ts';
import { CONFLICT, bodyOf } from './plan-route-kit.ts';
import { activityHandler, phaseHandler, stepHandler } from './plan-work-routes.ts';
import { PlanExistsError, PlanHasErrorsError, createPlanFolder } from './plan-writes.ts';
import { ProjectPathError } from '../folder/folder-paths.ts';
import { NoFolderError } from '../folder/project-folder.ts';
import { BAD_REQUEST, NOT_FOUND, sendError } from '../http/http-errors.ts';
import { InvalidRepoDirError, resolveRepoDir } from '../repo/repo-dir.ts';

import type { PlanHub } from './plan-hub.ts';
import type { PlanHandler } from './plan-route-kit.ts';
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

// The plan routes (PRD-plan-canvas §11, ADR-006): read plans, start one, propose changes and decide
// them, check a diagram, and stream plan events to the web app.

const CREATED: number = 201;
/** A plan whose `plan.md` cannot be read at all (PlanFormatError). */
const UNPROCESSABLE: number = 422;
const OK: number = 200;
/** `gh` failed: the request was fine, the tool behind it was not. */
const BAD_GATEWAY: number = 502;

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
    DecisionError,
    HandoffError,
    MarkdownLinkError,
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
  } else if (err instanceof GitHubCliError) {
    sendError(res, BAD_GATEWAY, err.message);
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
  router.get(API_ROUTES.agentInbox, handled(inboxHandler(options)));
  router.post(API_ROUTES.diagramCheck, handled(checkHandler()));
  router.get(API_ROUTES.plans, handled(listHandler(options)));
  router.post(API_ROUTES.plans, handled(createHandler(options)));
  router.get(one, handled(readHandler(options)));
  router.post(`${one}/open`, handled(openHandler(options)));
  router.get(`${one}/proposals`, handled(listProposalsHandler(options)));
  router.post(`${one}/proposals`, handled(proposeHandler(options)));
  router.get(`${one}/proposals/:id`, handled(getProposalHandler(options)));
  router.post(`${one}/proposals/:id/decision`, browserOnly, handled(decisionHandler(options)));
  addWorkRoutes(router, one, options);
}

/** Phases, questions, steps, the agent panel, and decisions as ADRs (PRD-plan-canvas §7.2–7.4). */
function addWorkRoutes(router: Router, one: string, options: PlanRoutesOptions): void {
  router.post(`${one}/phase`, handled(phaseHandler(options)));
  router.post(`${one}/steps`, handled(stepHandler(options)));
  router.get(`${one}/activity`, handled(activityHandler(options)));
  router.get(`${one}/questions`, handled(listQuestionsHandler(options)));
  router.post(`${one}/questions`, handled(askHandler(options)));
  router.get(`${one}/questions/:id`, handled(getQuestionHandler(options)));
  router.post(`${one}/questions/:id/answer`, browserOnly, handled(answerHandler(options)));
  router.post(`${one}/decisions`, browserOnly, handled(decisionsHandler(options)));
  router.post(`${one}/messages`, browserOnly, handled(sendMessageHandler(options)));
  addHandoffRoutes(router, one, options);
}

/** Handing the plan off (PRD-plan-canvas §7.5), and an agent asking the user to. */
function addHandoffRoutes(router: Router, one: string, options: PlanRoutesOptions): void {
  router.get(`${one}/handoff`, handled(previewHandler(options)));
  router.post(`${one}/handoff`, browserOnly, handled(handoffHandler(options)));
  router.post(`${one}/handoff-asks`, handled(askHandoffHandler(options)));
  router.get(`${one}/handoff-asks/:id`, handled(getHandoffAskHandler(options)));
}

/** The plan routes. The web app and the MCP wrapper may call them, nothing else (ADR-006). */
export function createPlanRouter(options: PlanRoutesOptions): Router {
  const router: Router = Router();
  router.use([API_ROUTES.plans, API_ROUTES.diagramCheck], planAccess(options.hub));
  addUserRoutes(router, options);
  addPlanRoutes(router, options);
  return router;
}
