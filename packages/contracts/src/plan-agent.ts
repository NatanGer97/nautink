import { z } from 'zod';

import { planPhaseSchema } from './plan.ts';

import type { PlanPhase } from './plan.ts';

// Working phase by phase with an agent (PRD-plan-canvas §7.2, §7.4): questions the agent asks, the
// steps it reports, moving the plan to a phase, and recording a chosen option as an ADR.

const MAX_AGENT_NAME: number = 80;
/** A question or a step is one short line; the limit keeps the agent panel readable. */
const MAX_LINE: number = 2000;
const MAX_CHOICES: number = 12;

/** `POST /api/plans/<slug>/questions`: the agent asks the user. */
export interface AskQuestionRequest {
  agent: string;
  text: string;
  choices: string[];
}

export const askQuestionRequestSchema: z.ZodType<AskQuestionRequest> = z.object({
  agent: z.string().min(1).max(MAX_AGENT_NAME),
  text: z
    .string()
    .min(1)
    .max(MAX_LINE)
    .regex(/^[^\n]+$/, 'Ask in one line.'),
  choices: z.array(z.string().min(1).max(MAX_LINE)).max(MAX_CHOICES),
});

export type QuestionStatus = 'pending' | 'answered';

/** A question the agent asked, as the server keeps it until the user answers. */
export interface AgentQuestion {
  id: string;
  slug: string;
  agent: string;
  text: string;
  choices: string[];
  status: QuestionStatus;
  answer: string | null;
  /** The question item written to the plan with the answer, or `null` before it. */
  itemId: string | null;
  createdAt: number;
}

export const agentQuestionSchema: z.ZodType<AgentQuestion> = z.object({
  id: z.string(),
  slug: z.string(),
  agent: z.string(),
  text: z.string(),
  choices: z.array(z.string()),
  status: z.enum(['pending', 'answered']),
  answer: z.string().nullable(),
  itemId: z.string().nullable(),
  createdAt: z.number(),
});

/** `GET /api/plans/<slug>/questions`: the questions still waiting for the user. */
export interface QuestionListResponse {
  questions: AgentQuestion[];
}

export const questionListResponseSchema: z.ZodType<QuestionListResponse> = z.object({
  questions: z.array(agentQuestionSchema),
});

/** `POST /api/plans/<slug>/questions/<id>/answer`. */
export interface AnswerRequest {
  answer: string;
}

export const answerRequestSchema: z.ZodType<AnswerRequest> = z.object({
  answer: z
    .string()
    .trim()
    .min(1, 'Write an answer.')
    .max(MAX_LINE)
    .regex(/^[^\n]+$/, 'Answer in one line.'),
});

/** `POST /api/plans/<slug>/phase`. */
export interface SetPhaseRequest {
  phase: PlanPhase;
}

export const setPhaseRequestSchema: z.ZodType<SetPhaseRequest> = z.object({
  phase: planPhaseSchema,
});

/** `POST /api/plans/<slug>/steps`: one line on what the agent did. */
export interface StepRequest {
  agent: string;
  text: string;
}

export const stepRequestSchema: z.ZodType<StepRequest> = z.object({
  agent: z.string().min(1).max(MAX_AGENT_NAME),
  text: z
    .string()
    .min(1)
    .max(MAX_LINE)
    .regex(/^[^\n]+$/, 'Report one line.'),
});

/** What a line in the agent panel is about. */
export type ActivityKind =
  | 'step'
  | 'proposal'
  | 'decision'
  | 'question'
  | 'answer'
  | 'phase'
  | 'adr'
  | 'handoff'
  | 'message';

/** One line in the agent panel. */
export interface PlanActivity {
  id: string;
  slug: string;
  /** Who did it: an agent's name, or `You`. */
  actor: string;
  kind: ActivityKind;
  text: string;
  at: number;
}

export const planActivitySchema: z.ZodType<PlanActivity> = z.object({
  id: z.string(),
  slug: z.string(),
  actor: z.string(),
  kind: z.enum([
    'step',
    'proposal',
    'decision',
    'question',
    'answer',
    'phase',
    'adr',
    'handoff',
    'message',
  ]),
  text: z.string(),
  at: z.number(),
});

/** `GET /api/plans/<slug>/activity`: the plan's agent panel lines, oldest first. */
export interface ActivityListResponse {
  activity: PlanActivity[];
}

export const activityListResponseSchema: z.ZodType<ActivityListResponse> = z.object({
  activity: z.array(planActivitySchema),
});

/** `POST /api/plans/<slug>/decisions`: record a chosen option as an ADR. */
export interface RecordDecisionRequest {
  optionId: string;
}

export const recordDecisionRequestSchema: z.ZodType<RecordDecisionRequest> = z.object({
  optionId: z.string().min(1),
});

/** Where the ADR was written, relative to the repo. */
export interface RecordDecisionResponse {
  adr: string;
  label: string;
}

export const recordDecisionResponseSchema: z.ZodType<RecordDecisionResponse> = z.object({
  adr: z.string(),
  label: z.string(),
});

/** The URL of one of a plan's routes: `planRoute('a', 'questions', 'q1')`. */
export function planRoute(slug: string, ...parts: string[]): string {
  return [`/api/plans/${encodeURIComponent(slug)}`, ...parts.map(encodeURIComponent)].join('/');
}
