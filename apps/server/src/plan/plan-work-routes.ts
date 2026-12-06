import { setPhaseRequestSchema, stepRequestSchema } from '@nautink/contracts/plan-agent';

import { readPlanFolder } from './plan-files.ts';
import { actorOf, bodyOf, slugOf } from './plan-route-kit.ts';
import { changePlan } from './plan-writes.ts';

import type { PlanHandler, PlanRouteOptions } from './plan-route-kit.ts';
import type { Plan } from '@nautink/contracts/plan';
import type {
  ActivityListResponse,
  PlanActivity,
  SetPhaseRequest,
  StepRequest,
} from '@nautink/contracts/plan-agent';
import type { Request, Response } from 'express';

// Working phase by phase (PRD-plan-canvas §7.2): move the plan to a phase, report a step, and read
// the agent panel's lines.

const CREATED: number = 201;

function withPhase(plan: Plan, phase: Plan['meta']['phase']): Plan {
  if (!plan.meta.phases.includes(phase)) {
    throw new RangeError(
      `"${phase}" is not one of this plan's phases: ${plan.meta.phases.join(', ')}.`,
    );
  }
  return { ...plan, meta: { ...plan.meta, phase } };
}

/** `POST /api/plans/<slug>/phase`: the agent or the user moves the plan to a phase. */
export function phaseHandler(options: PlanRouteOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const request: SetPhaseRequest | null = bodyOf(req, res, setPhaseRequestSchema);
    if (request === null) {
      return;
    }
    const slug: string = slugOf(req);
    await changePlan(options.projectFolder.require(), slug, (plan: Plan) =>
      withPhase(plan, request.phase),
    );
    options.hub.activity.add(slug, {
      actor: actorOf(res),
      kind: 'phase',
      text: `Moved to ${request.phase}`,
    });
    res.json(request);
  };
}

/** `POST /api/plans/<slug>/steps`: one line on what the agent did. */
export function stepHandler(options: PlanRouteOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const request: StepRequest | null = bodyOf(req, res, stepRequestSchema);
    if (request === null) {
      return;
    }
    await readPlanFolder(options.projectFolder.require(), slugOf(req));
    const activity: PlanActivity = options.hub.activity.add(slugOf(req), {
      actor: request.agent,
      kind: 'step',
      text: request.text,
    });
    res.status(CREATED).json(activity);
  };
}

/** `GET /api/plans/<slug>/activity`: the agent panel's lines, oldest first. */
export function activityHandler(options: PlanRouteOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    await readPlanFolder(options.projectFolder.require(), slugOf(req));
    const body: ActivityListResponse = { activity: options.hub.activity.list(slugOf(req)) };
    res.json(body);
  };
}
