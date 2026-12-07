import { callerOf } from './plan-access.ts';
import { BAD_REQUEST, describeIssues, sendError } from '../http/http-errors.ts';

import type { PlanCaller } from './plan-access.ts';
import type { PlanHub } from './plan-hub.ts';
import type { ProjectFolder } from '../folder/project-folder.ts';
import type { Request, Response } from 'express';
import type { z } from 'zod';

// What the plan route modules share: their options, the handler shape, and reading a request.

export interface PlanRouteOptions {
  projectFolder: ProjectFolder;
  hub: PlanHub;
}

export type PlanHandler = (req: Request, res: Response) => Promise<void>;

export const CONFLICT: number = 409;
const MS_PER_SECOND: number = 1000;
/** The longest an agent may wait for the user in one call: an hour. */
const MAX_WAIT_SECONDS: number = 3600;

export function slugOf(req: Request): string {
  return String(req.params.slug);
}

function waitText(req: Request): string {
  const raw: unknown = req.query.wait;
  if (raw === undefined) {
    return '0';
  }
  return typeof raw === 'string' ? raw : JSON.stringify(raw);
}

/** `?wait=<seconds>`: how long the agent waits for the user before it gets `pending`. */
export function waitMs(req: Request): number {
  const text: string = waitText(req);
  const seconds: number = Number(text);
  if (text.trim() === '' || !Number.isFinite(seconds) || seconds < 0) {
    throw new RangeError(`"wait" must be a number of seconds, got "${text}".`);
  }
  return Math.min(seconds, MAX_WAIT_SECONDS) * MS_PER_SECOND;
}

/** Parses the body with `schema`, or answers 400 and returns `null`. */
export function bodyOf<T>(req: Request, res: Response, schema: z.ZodType<T>): T | null {
  const parsed: z.ZodSafeParseResult<T> = schema.safeParse(req.body);
  if (!parsed.success) {
    sendError(res, BAD_REQUEST, describeIssues(parsed.error));
    return null;
  }
  return parsed.data;
}

/** Who acted, for the agent panel: the agent's name, or `You` in the app. */
export function actorOf(res: Response): string {
  const caller: PlanCaller = callerOf(res);
  return caller.kind === 'agent' ? caller.agent : 'You';
}
