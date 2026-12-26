import { planEventSchema, trustStateSchema } from '@nautink/contracts/plan-events';
import {
  proposalListResponseSchema,
  proposalSchema,
  proposalsUrl,
} from '@nautink/contracts/plan-proposal';
import { API_ROUTES } from '@nautink/contracts/routes';

import { JSON_HEADERS, readJson } from '../lib/api-json.ts';
import { followSse } from '../lib/follow-sse.ts';

import type { FetchLike } from '../lib/api-json.ts';
import type { PlanEvent, TrustDecision, TrustState } from '@nautink/contracts/plan-events';
import type {
  Proposal,
  ProposalDecision,
  ProposalListResponse,
} from '@nautink/contracts/plan-proposal';

// The app's side of the agent routes (ADR-006): plan events, repo trust, and proposals to decide.

/** Follows `GET /api/plans/events` until `signal` aborts. */
export async function followPlanEvents(
  signal: AbortSignal,
  onEvent: (event: PlanEvent) => void,
  fetchImpl: FetchLike = fetch,
): Promise<void> {
  await followSse(
    { route: API_ROUTES.planEvents, schema: planEventSchema, signal, onEvent },
    fetchImpl,
  );
}

/** The repos agents may plan in, and the ones waiting for the user. */
export async function fetchTrust(fetchImpl: FetchLike = fetch): Promise<TrustState> {
  const response: Response = await fetchImpl(API_ROUTES.planTrust, { headers: JSON_HEADERS });
  return readJson(response, API_ROUTES.planTrust, trustStateSchema);
}

/** Allows or refuses agents in a repo. */
export async function sendTrust(
  decision: TrustDecision,
  fetchImpl: FetchLike = fetch,
): Promise<TrustState> {
  const response: Response = await fetchImpl(API_ROUTES.planTrust, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(decision),
  });
  return readJson(response, API_ROUTES.planTrust, trustStateSchema);
}

/** The plan's proposals still waiting for the user. */
export async function fetchProposals(
  slug: string,
  fetchImpl: FetchLike = fetch,
): Promise<Proposal[]> {
  const url: string = proposalsUrl(slug);
  const response: Response = await fetchImpl(url, { headers: JSON_HEADERS });
  const body: ProposalListResponse = await readJson(response, url, proposalListResponseSchema);
  return body.proposals;
}

/** Accepts the operations at `accept` (by index) and rejects the rest. */
export async function sendDecision(
  proposal: Proposal,
  decision: ProposalDecision,
  fetchImpl: FetchLike = fetch,
): Promise<Proposal> {
  const url: string = `${proposalsUrl(proposal.slug, proposal.id)}/decision`;
  const response: Response = await fetchImpl(url, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(decision),
  });
  return readJson(response, url, proposalSchema);
}
