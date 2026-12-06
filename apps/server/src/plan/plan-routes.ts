import { API_ROUTES } from '@nautink/contracts/routes';
import { PlanFormatError } from '@nautink/plan-core/errors';
import { readPlan } from '@nautink/plan-core/read-plan';
import { Router } from 'express';

import { PlanNotFoundError, listPlans, readPlanFolder } from './plan-files.ts';
import { ProjectPathError } from '../folder/folder-paths.ts';
import { NoFolderError } from '../folder/project-folder.ts';
import { BAD_REQUEST, NOT_FOUND, sendError } from '../http/http-errors.ts';
import { guardSameOrigin } from '../http/same-origin-guard.ts';

import type { ProjectFolder } from '../folder/project-folder.ts';
import type { PlanListResponse, PlanReadResponse } from '@nautink/contracts/plan-api';
import type { Request, RequestHandler, Response } from 'express';

/** A plan whose `plan.md` cannot be read at all (PlanFormatError). */
const UNPROCESSABLE: number = 422;

export interface PlanRoutesOptions {
  projectFolder: ProjectFolder;
}

/** Turns the plan errors into their HTTP answers; anything else is a real fault and rethrown. */
function sendPlanError(res: Response, err: unknown): void {
  if (err instanceof NoFolderError || err instanceof ProjectPathError) {
    sendError(res, BAD_REQUEST, err.message);
  } else if (err instanceof PlanNotFoundError) {
    sendError(res, NOT_FOUND, err.message);
  } else if (err instanceof PlanFormatError) {
    sendError(res, UNPROCESSABLE, err.message);
  } else {
    throw err;
  }
}

type PlanHandler = (req: Request, res: Response) => Promise<void>;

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

/** The plan routes (PRD-plan-canvas §11): list the project's plans and read one. */
export function createPlanRouter(options: PlanRoutesOptions): Router {
  const router: Router = Router();
  router.use(API_ROUTES.plans, guardSameOrigin);
  router.get(API_ROUTES.plans, handled(listHandler(options)));
  router.get(`${API_ROUTES.plans}/:slug`, handled(readHandler(options)));
  return router;
}
