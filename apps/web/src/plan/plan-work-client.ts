import {
  activityListResponseSchema,
  agentQuestionSchema,
  planRoute,
  questionListResponseSchema,
  recordDecisionResponseSchema,
  setPhaseRequestSchema,
} from '@nautink/contracts/plan-agent';
import { sendMessageResponseSchema } from '@nautink/contracts/plan-channel';

import { JSON_HEADERS, readJson } from '../lib/api-json.ts';

import type { FetchLike } from '../lib/api-json.ts';
import type { PlanPhase } from '@nautink/contracts/plan';
import type {
  AgentQuestion,
  PlanActivity,
  RecordDecisionResponse,
  SetPhaseRequest,
} from '@nautink/contracts/plan-agent';
import type { SendMessageResponse } from '@nautink/contracts/plan-channel';
import type { z } from 'zod';

// The app's side of working phase by phase (PRD-plan-canvas §7.2–7.4): questions to answer, the agent
// panel's lines, the plan's phase, and decisions recorded as ADRs.

async function getJson<T>(url: string, schema: z.ZodType<T>, fetchImpl: FetchLike): Promise<T> {
  return readJson(await fetchImpl(url, { headers: JSON_HEADERS }), url, schema);
}

async function postJson<T>(
  url: string,
  body: unknown,
  ...[schema, fetchImpl]: [z.ZodType<T>, FetchLike]
): Promise<T> {
  const response: Response = await fetchImpl(url, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  });
  return readJson(response, url, schema);
}

/** The plan's questions still waiting for the user. */
export async function fetchQuestions(
  slug: string,
  fetchImpl: FetchLike = fetch,
): Promise<AgentQuestion[]> {
  const url: string = planRoute(slug, 'questions');
  return (await getJson(url, questionListResponseSchema, fetchImpl)).questions;
}

/** The agent panel's lines for the plan, oldest first. */
export async function fetchActivity(
  slug: string,
  fetchImpl: FetchLike = fetch,
): Promise<PlanActivity[]> {
  const url: string = planRoute(slug, 'activity');
  return (await getJson(url, activityListResponseSchema, fetchImpl)).activity;
}

export async function sendAnswer(
  question: AgentQuestion,
  answer: string,
  fetchImpl: FetchLike = fetch,
): Promise<AgentQuestion> {
  const url: string = planRoute(question.slug, 'questions', question.id, 'answer');
  return postJson(url, { answer }, agentQuestionSchema, fetchImpl);
}

export async function sendPhase(
  slug: string,
  phase: PlanPhase,
  fetchImpl: FetchLike = fetch,
): Promise<SetPhaseRequest> {
  return postJson(planRoute(slug, 'phase'), { phase }, setPhaseRequestSchema, fetchImpl);
}

/** Records the chosen option as an ADR. */
export async function sendRecordDecision(
  slug: string,
  optionId: string,
  fetchImpl: FetchLike = fetch,
): Promise<RecordDecisionResponse> {
  const url: string = planRoute(slug, 'decisions');
  return postJson(url, { optionId }, recordDecisionResponseSchema, fetchImpl);
}

/** Sends the user's message to the Claude Code sessions listening in the plan's repo. */
export async function sendAgentMessage(
  slug: string,
  text: string,
  fetchImpl: FetchLike = fetch,
): Promise<SendMessageResponse> {
  return postJson(planRoute(slug, 'messages'), { text }, sendMessageResponseSchema, fetchImpl);
}
