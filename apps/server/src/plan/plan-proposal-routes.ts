import { proposalDecisionSchema, proposeRequestSchema } from '@nautink/contracts/plan-proposal';
import { applyOperations, applyProposalOperations } from '@nautink/plan-core/apply-operations';

import { callerOf } from './plan-access.ts';
import { CONFLICT, slugOf, waitMs } from './plan-route-kit.ts';
import { changePlan, readPlanWithFiles } from './plan-writes.ts';
import { BAD_REQUEST, NOT_FOUND, describeIssues, sendError } from '../http/http-errors.ts';

import type { PlanHandler, PlanRouteOptions } from './plan-route-kit.ts';
import type { Plan } from '@nautink/contracts/plan';
import type {
  Proposal,
  ProposalDecision,
  ProposalListResponse,
  ProposalOperation,
  ProposeRequest,
} from '@nautink/contracts/plan-proposal';
import type { AppliedOperations } from '@nautink/plan-core/apply-operations';
import type { Request, Response } from 'express';
import type { z } from 'zod';

// Proposals (PRD-plan-canvas §7.3, ADR-006): an agent proposes, the user decides in the app, and only
// then does Nautink write the plan's files.

export type ProposalRoutesOptions = PlanRouteOptions;

/** The agent's proposal, or `null` after answering 400 (not an agent, or a bad body). */
function proposeRequest(req: Request, res: Response): ProposeRequest | null {
  if (callerOf(res).kind !== 'agent') {
    sendError(res, BAD_REQUEST, 'Only an agent proposes; edit the plan in the app instead.');
    return null;
  }
  const parsed: z.ZodSafeParseResult<ProposeRequest> = proposeRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    sendError(res, BAD_REQUEST, describeIssues(parsed.error));
    return null;
  }
  return parsed.data;
}

/** Keeps the proposal for the user and logs it for the agent panel. */
function createProposal(
  options: ProposalRoutesOptions,
  slug: string,
  ...[request, applied]: [ProposeRequest, AppliedOperations]
): Proposal {
  const created: Proposal = options.hub.proposals.create(slug, request, applied.operations);
  options.hub.activity.add(slug, {
    actor: request.agent,
    kind: 'proposal',
    text: `Proposed ${String(applied.operations.length)}: ${request.summary}`,
  });
  return created;
}

/** `POST /api/plans/<slug>/proposals`: checks the operations, keeps them, waits for the user. */
export function proposeHandler(options: ProposalRoutesOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const request: ProposeRequest | null = proposeRequest(req, res);
    if (request === null) {
      return;
    }
    const wait: number = waitMs(req);
    const { read } = await readPlanWithFiles(options.projectFolder.require(), slugOf(req));
    const applied: AppliedOperations = applyOperations(read.plan, request.operations);
    const created: Proposal = createProposal(options, slugOf(req), request, applied);
    res.json(await options.hub.proposals.wait(created.id, wait));
  };
}

export function listProposalsHandler(options: ProposalRoutesOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const body: ProposalListResponse = { proposals: options.hub.proposals.pending(slugOf(req)) };
    res.json(body);
    await Promise.resolve();
  };
}

function findProposal(
  options: ProposalRoutesOptions,
  req: Request,
  res: Response,
): Proposal | null {
  const proposal: Proposal | null = options.hub.proposals.get(slugOf(req), String(req.params.id));
  if (proposal === null) {
    sendError(res, NOT_FOUND, `No proposal ${String(req.params.id)} for this plan.`);
  }
  return proposal;
}

/** `GET /api/plans/<slug>/proposals/<id>`, waiting like `propose` when `?wait=` is given. */
export function getProposalHandler(options: ProposalRoutesOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const proposal: Proposal | null = findProposal(options, req, res);
    if (proposal !== null) {
      res.json(await options.hub.proposals.wait(proposal.id, waitMs(req)));
    }
  };
}

/** The operations the user accepted, by index. Throws `RangeError` for an index that is not there. */
function acceptedOperations(proposal: Proposal, decision: ProposalDecision): ProposalOperation[] {
  const missing: number | undefined = decision.accept.find(
    (index: number) => index >= proposal.operations.length,
  );
  if (missing !== undefined) {
    throw new RangeError(`The proposal has no operation ${String(missing + 1)}.`);
  }
  return proposal.operations.filter((...[, index]: [ProposalOperation, number]) =>
    decision.accept.includes(index),
  );
}

/** What the user did with a proposal, for the agent panel. */
function decisionLine(proposal: Proposal, accepted: number): string {
  const total: number = proposal.operations.length;
  if (accepted === 0) {
    return `Rejected: ${proposal.summary}`;
  }
  const count: string = accepted === total ? 'all' : `${String(accepted)} of ${String(total)}`;
  return `Accepted ${count}: ${proposal.summary}`;
}

/** Applies the accepted operations to the plan as it is on disk now, and writes it. */
async function applyAccepted(
  options: ProposalRoutesOptions,
  proposal: Proposal,
  accepted: ProposalOperation[],
): Promise<string[]> {
  let touchedIds: string[] = [];
  await changePlan(options.projectFolder.require(), proposal.slug, (plan: Plan) => {
    const result: { plan: Plan; touchedIds: string[] } = applyProposalOperations(plan, accepted);
    touchedIds = result.touchedIds;
    return result.plan;
  });
  return touchedIds;
}

/** Writes what the user accepted, logs it for the agent panel, and settles the proposal. */
async function decide(
  options: ProposalRoutesOptions,
  proposal: Proposal,
  accepted: ProposalOperation[],
): Promise<Proposal> {
  const touchedIds: string[] =
    accepted.length === 0 ? [] : await applyAccepted(options, proposal, accepted);
  options.hub.activity.add(proposal.slug, {
    actor: 'You',
    kind: 'decision',
    text: decisionLine(proposal, accepted.length),
  });
  if (accepted.length === 0) {
    return options.hub.proposals.decide(proposal.id, 'rejected', []);
  }
  const status: Proposal['status'] =
    accepted.length === proposal.operations.length ? 'accepted' : 'partly';
  return options.hub.proposals.decide(proposal.id, status, touchedIds);
}

/** `POST /api/plans/<slug>/proposals/<id>/decision`: the user accepts all, some or none. */
export function decisionHandler(options: ProposalRoutesOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const parsed: z.ZodSafeParseResult<ProposalDecision> = proposalDecisionSchema.safeParse(
      req.body,
    );
    const proposal: Proposal | null = parsed.success ? findProposal(options, req, res) : null;
    if (!parsed.success) {
      sendError(res, BAD_REQUEST, describeIssues(parsed.error));
    } else if (proposal?.status === 'pending') {
      res.json(await decide(options, proposal, acceptedOperations(proposal, parsed.data)));
    } else if (proposal !== null) {
      sendError(res, CONFLICT, `This proposal was already ${proposal.status}.`);
    }
  };
}
