import { proposalDecisionSchema, proposeRequestSchema } from '@nautink/contracts/plan-proposal';
import { applyOperations, applyProposalOperations } from '@nautink/plan-core/apply-operations';
import { hasPlanErrors } from '@nautink/plan-core/read-plan';
import { writePlanChanges } from '@nautink/plan-core/write-plan';

import { callerOf } from './plan-access.ts';
import { readPlanWithFiles, writePlanFolder } from './plan-writes.ts';
import { BAD_REQUEST, NOT_FOUND, describeIssues, sendError } from '../http/http-errors.ts';

import type { PlanHub } from './plan-hub.ts';
import type { ProjectFolder } from '../folder/project-folder.ts';
import type { PlanProblem } from '@nautink/contracts/plan';
import type {
  Proposal,
  ProposalDecision,
  ProposalListResponse,
  ProposalOperation,
  ProposeRequest,
} from '@nautink/contracts/plan-proposal';
import type { AppliedOperations } from '@nautink/plan-core/apply-operations';
import type { PlanReadResult } from '@nautink/plan-core/read-plan';
import type { Request, Response } from 'express';
import type { z } from 'zod';

// Proposals (PRD-plan-canvas §7.3, ADR-006): an agent proposes, the user decides in the app, and only
// then does Nautink write the plan's files.

export interface ProposalRoutesOptions {
  projectFolder: ProjectFolder;
  hub: PlanHub;
}

export type PlanHandler = (req: Request, res: Response) => Promise<void>;

const CONFLICT: number = 409;
const MS_PER_SECOND: number = 1000;
/** The longest an agent may wait for the user in one call: an hour. */
const MAX_WAIT_SECONDS: number = 3600;

function slugOf(req: Request): string {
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
function waitMs(req: Request): number {
  const text: string = waitText(req);
  const seconds: number = Number(text);
  if (text.trim() === '' || !Number.isFinite(seconds) || seconds < 0) {
    throw new RangeError(`"wait" must be a number of seconds, got "${text}".`);
  }
  return Math.min(seconds, MAX_WAIT_SECONDS) * MS_PER_SECOND;
}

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
    const created: Proposal = options.hub.proposals.create(
      slugOf(req),
      request,
      applied.operations,
    );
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

function firstError(read: PlanReadResult): string {
  const problem: PlanProblem | undefined = read.problems.find(
    (entry: PlanProblem) => entry.severity === 'error',
  );
  return problem === undefined
    ? ''
    : ` ${problem.file}:${String(problem.line)}: ${problem.message}`;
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

/** The plan's files and the plan, or `PlanHasErrorsError` when Nautink cannot write it safely. */
async function readWritablePlan(
  root: string,
  slug: string,
): Promise<{ files: Map<string, string>; read: PlanReadResult }> {
  const found: { files: Map<string, string>; read: PlanReadResult } = await readPlanWithFiles(
    root,
    slug,
  );
  if (hasPlanErrors(found.read)) {
    throw new PlanHasErrorsError(
      `Fix the errors in the plan's files before accepting.${firstError(found.read)}`,
    );
  }
  return found;
}

/** Applies the accepted operations to the plan as it is on disk now, writes it, and settles. */
async function decide(
  options: ProposalRoutesOptions,
  proposal: Proposal,
  accepted: ProposalOperation[],
): Promise<Proposal> {
  if (accepted.length === 0) {
    return options.hub.proposals.settle(proposal.id, 'rejected', []);
  }
  const root: string = options.projectFolder.require();
  const { files, read } = await readWritablePlan(root, proposal.slug);
  const result: { plan: PlanReadResult['plan']; touchedIds: string[] } = applyProposalOperations(
    read.plan,
    accepted,
  );
  await writePlanFolder(root, proposal.slug, writePlanChanges(files, read, result.plan));
  const status: Proposal['status'] =
    accepted.length === proposal.operations.length ? 'accepted' : 'partly';
  return options.hub.proposals.settle(proposal.id, status, result.touchedIds);
}

/** Thrown when a plan cannot be written because its files have errors. */
export class PlanHasErrorsError extends Error {
  override name: string = 'PlanHasErrorsError';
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
