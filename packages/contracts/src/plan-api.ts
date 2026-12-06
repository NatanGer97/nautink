import { z } from 'zod';

import {
  itemIdSchema,
  planItemSchema,
  planLayoutSchema,
  planMetaSchema,
  planPhaseSchema,
  planSlugSchema,
  planStatusSchema,
} from './plan.ts';

import type { ItemLocation, Plan, PlanPhase, PlanProblem, PlanStatus } from './plan.ts';

// The plan routes (PRD-plan-canvas §11): `GET /api/plans` lists the plans of the project folder,
// `GET /api/plans/<slug>` reads one.

/** The folder, relative to the project folder, that holds one folder per plan (ADR-005). */
export const PLANS_FOLDER: string = 'docs/plan';

/** One plan in the list. `error` says why a plan cannot be read; its other fields are then `null`. */
export interface PlanListEntry {
  slug: string;
  title: string | null;
  phase: PlanPhase | null;
  status: PlanStatus | null;
  error: string | null;
}

export const planListEntrySchema: z.ZodType<PlanListEntry> = z.object({
  slug: planSlugSchema,
  title: z.string().nullable(),
  phase: planPhaseSchema.nullable(),
  status: planStatusSchema.nullable(),
  error: z.string().nullable(),
});

/** `GET /api/plans`. */
export interface PlanListResponse {
  folder: string;
  plans: PlanListEntry[];
}

export const planListResponseSchema: z.ZodType<PlanListResponse> = z.object({
  folder: z.string(),
  plans: z.array(planListEntrySchema),
});

export const planSchema: z.ZodType<Plan> = z.object({
  slug: planSlugSchema,
  meta: planMetaSchema,
  items: z.array(planItemSchema),
  layout: planLayoutSchema,
});

const itemLocationSchema: z.ZodType<ItemLocation> = z.object({
  file: z.string(),
  line: z.int().nonnegative(),
});

export const planProblemSchema: z.ZodType<PlanProblem> = z.object({
  severity: z.enum(['error', 'warning']),
  file: z.string(),
  line: z.int().nonnegative(),
  message: z.string(),
});

/** `GET /api/plans/<slug>`: the plan, where each item came from, and what is wrong in its files. */
export interface PlanReadResponse {
  plan: Plan;
  locations: Record<string, ItemLocation>;
  newIds: string[];
  problems: PlanProblem[];
}

export const planReadResponseSchema: z.ZodType<PlanReadResponse> = z.object({
  plan: planSchema,
  locations: z.record(itemIdSchema, itemLocationSchema),
  newIds: z.array(itemIdSchema),
  problems: z.array(planProblemSchema),
});

/** The URL of one plan. */
export function planUrl(slug: string): string {
  return `/api/plans/${encodeURIComponent(slug)}`;
}
