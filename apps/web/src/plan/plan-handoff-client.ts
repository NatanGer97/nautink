import { planRoute } from '@nautink/contracts/plan-agent';
import { handoffPreviewSchema, handoffResultSchema } from '@nautink/contracts/plan-handoff';

import { JSON_HEADERS, readJson } from '../lib/api-json.ts';

import type { FetchLike } from '../lib/api-json.ts';
import type {
  HandoffPreview,
  HandoffRequest,
  HandoffResult,
} from '@nautink/contracts/plan-handoff';

// The app's side of handoff (PRD-plan-canvas §7.5).

export async function fetchHandoffPreview(
  slug: string,
  fetchImpl: FetchLike = fetch,
): Promise<HandoffPreview> {
  const url: string = planRoute(slug, 'handoff');
  return readJson(await fetchImpl(url, { headers: JSON_HEADERS }), url, handoffPreviewSchema);
}

export async function sendHandoff(
  slug: string,
  request: HandoffRequest,
  fetchImpl: FetchLike = fetch,
): Promise<HandoffResult> {
  const url: string = planRoute(slug, 'handoff');
  const response: Response = await fetchImpl(url, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(request),
  });
  return readJson(response, url, handoffResultSchema);
}
