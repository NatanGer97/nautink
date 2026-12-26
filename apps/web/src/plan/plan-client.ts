import {
  planListResponseSchema,
  planReadResponseSchema,
  planUrl,
} from '@nautink/contracts/plan-api';
import { API_ROUTES } from '@nautink/contracts/routes';

import { JSON_HEADERS, readJson } from '../lib/api-json.ts';

import type { FetchLike } from '../lib/api-json.ts';
import type { PlanListResponse, PlanReadResponse } from '@nautink/contracts/plan-api';

/** The project folder's plans (`GET /api/plans`). */
export async function fetchPlanList(fetchImpl: FetchLike = fetch): Promise<PlanListResponse> {
  const response: Response = await fetchImpl(API_ROUTES.plans, { headers: JSON_HEADERS });
  return readJson(response, API_ROUTES.plans, planListResponseSchema);
}

/** One plan read from its folder (`GET /api/plans/<slug>`). */
export async function fetchPlan(
  slug: string,
  fetchImpl: FetchLike = fetch,
): Promise<PlanReadResponse> {
  const url: string = planUrl(slug);
  const response: Response = await fetchImpl(url, { headers: JSON_HEADERS });
  return readJson(response, url, planReadResponseSchema);
}
