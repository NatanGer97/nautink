import { z } from 'zod';

import { agentQuestionSchema, planActivitySchema } from './plan-agent.ts';
import { proposalSchema } from './plan-proposal.ts';
import { planAgentSchema, planPhaseSchema, planSlugSchema } from './plan.ts';

import type { AgentQuestion, PlanActivity } from './plan-agent.ts';
import type { Proposal } from './plan-proposal.ts';
import type { PlanAgent, PlanPhase } from './plan.ts';

// What the local server tells the web app about plans (ADR-006), the repo trust prompt, and the
// requests the MCP wrapper sends besides proposals.

/** An agent asking to plan in a repo the user has not allowed yet. */
export interface TrustRequest {
  repo: string;
  agent: string;
  requestedAt: number;
}

export const trustRequestSchema: z.ZodType<TrustRequest> = z.object({
  repo: z.string(),
  agent: z.string(),
  requestedAt: z.number(),
});

/** `GET /api/plans/trust`: the repos agents may plan in, and the requests waiting for an answer. */
export interface TrustState {
  trusted: string[];
  pending: TrustRequest[];
}

export const trustStateSchema: z.ZodType<TrustState> = z.object({
  trusted: z.array(z.string()),
  pending: z.array(trustRequestSchema),
});

/** `POST /api/plans/trust`: allow a repo, or revoke or refuse it. */
export interface TrustDecision {
  repo: string;
  isAllowed: boolean;
}

export const trustDecisionSchema: z.ZodType<TrustDecision> = z.object({
  repo: z.string().min(1),
  isAllowed: z.boolean(),
});

/** One event on `GET /api/plans/events`. */
export type PlanEvent =
  | { type: 'proposal'; proposal: Proposal }
  | { type: 'proposal-decided'; proposal: Proposal }
  | { type: 'trust-request'; request: TrustRequest }
  | { type: 'trust-decided'; repo: string; isAllowed: boolean }
  | { type: 'open-plan'; slug: string }
  | { type: 'question'; question: AgentQuestion }
  | { type: 'question-answered'; question: AgentQuestion }
  | { type: 'activity'; activity: PlanActivity }
  | { type: 'handoff-requested'; slug: string; agent: string };

export const planEventSchema: z.ZodType<PlanEvent> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('proposal'), proposal: proposalSchema }),
  z.object({ type: z.literal('proposal-decided'), proposal: proposalSchema }),
  z.object({ type: z.literal('trust-request'), request: trustRequestSchema }),
  z.object({ type: z.literal('trust-decided'), repo: z.string(), isAllowed: z.boolean() }),
  z.object({ type: z.literal('open-plan'), slug: planSlugSchema }),
  z.object({ type: z.literal('question'), question: agentQuestionSchema }),
  z.object({ type: z.literal('question-answered'), question: agentQuestionSchema }),
  z.object({ type: z.literal('activity'), activity: planActivitySchema }),
  z.object({ type: z.literal('handoff-requested'), slug: z.string(), agent: z.string() }),
]);

/** `POST /api/plans`: start a plan folder. */
export interface CreatePlanRequest {
  slug: string;
  title: string;
  source: string;
  phases: PlanPhase[];
  agent: PlanAgent;
}

export const createPlanRequestSchema: z.ZodType<CreatePlanRequest> = z.object({
  slug: planSlugSchema,
  title: z
    .string()
    .min(1)
    .regex(/^[^\n]+$/, 'Use one line.'),
  source: z.string().min(1).regex(/^\S+$/, 'Use a ticket link or "idea".'),
  phases: z.array(planPhaseSchema).min(1),
  agent: planAgentSchema,
});

/** `POST /api/plans/<slug>/open`: how many browser tabs show the app, and its address. */
export interface OpenPlanResponse {
  url: string;
  viewers: number;
}

export const openPlanResponseSchema: z.ZodType<OpenPlanResponse> = z.object({
  url: z.string(),
  viewers: z.int().nonnegative(),
});

/** `POST /api/diagrams/check`. */
export interface DiagramCheckRequest {
  code: string;
}

export const diagramCheckRequestSchema: z.ZodType<DiagramCheckRequest> = z.object({
  code: z.string(),
});

/** Whether Mermaid parses the code, and if not, its error and line. */
export interface DiagramCheckResponse {
  isValid: boolean;
  error: string | null;
  line: number | null;
}

export const diagramCheckResponseSchema: z.ZodType<DiagramCheckResponse> = z.object({
  isValid: z.boolean(),
  error: z.string().nullable(),
  line: z.int().positive().nullable(),
});

/** A plan route an agent called before the user allowed its repo: answered with this code. */
export const NOT_ALLOWED: string = 'not_allowed';

/** Headers the MCP wrapper sends with each call. */
export const AGENT_HEADERS: { cwd: string; agent: string } = {
  cwd: 'x-nautink-cwd',
  agent: 'x-nautink-agent',
};

/** The protocol version in `~/.nautink/server.json`; the MCP wrapper refuses any other. */
export const SERVER_FILE_VERSION: number = 1;

/** `~/.nautink/server.json` (ADR-006): how the MCP wrapper finds the running server. */
export interface ServerFile {
  pid: number;
  port: number;
  token: string;
  version: number;
}

export const serverFileSchema: z.ZodType<ServerFile> = z.object({
  pid: z.int().positive(),
  port: z.int().positive(),
  token: z.string().min(1),
  version: z.int(),
});
