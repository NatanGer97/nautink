import { z } from 'zod';

import { itemIdSchema, planItemSchema } from './plan.ts';

import type { PlanItem, PlanItemKind } from './plan.ts';

// Proposals (PRD-plan-canvas §6, §7.3; ADR-006): an agent never changes a plan; it sends a list of
// operations that the user accepts or rejects, whole or per operation.

/** The limits of ADR-006. Going over any of them is an explicit 400 error. */
export interface PlanLimits {
  operations: number;
  itemTextBytes: number;
  diagramBytes: number;
  items: number;
}

export const PLAN_LIMITS: PlanLimits = {
  operations: 200,
  itemTextBytes: 20_000,
  diagramBytes: 200_000,
  items: 500,
};

export const PLAN_ITEM_KINDS: readonly PlanItemKind[] = [
  'section',
  'note',
  'question',
  'option',
  'diagram',
  'task',
];

/**
 * A new item as an agent sends it: an item of its kind, with no id yet (Nautink gives one) and, for
 * a diagram, no file yet. Its fields are checked against the item's own schema when it is applied.
 */
export type ItemDraft = { kind: PlanItemKind; id?: string | undefined } & Record<string, unknown>;

export const itemDraftSchema: z.ZodType<ItemDraft> = z
  .object({ kind: z.enum(PLAN_ITEM_KINDS), id: itemIdSchema.optional() })
  .loose();

export interface AddOperation {
  op: 'add';
  item: ItemDraft;
}

/** Sets some fields of an item. The kind, the id and a diagram's file cannot change. */
export interface ChangeOperation {
  op: 'change';
  id: string;
  set: Record<string, unknown>;
}

export interface RemoveOperation {
  op: 'remove';
  id: string;
}

export type PlanOperation = AddOperation | ChangeOperation | RemoveOperation;

export const planOperationSchema: z.ZodType<PlanOperation> = z.discriminatedUnion('op', [
  z.object({ op: z.literal('add'), item: itemDraftSchema }),
  z.object({ op: z.literal('change'), id: itemIdSchema, set: z.record(z.string(), z.unknown()) }),
  z.object({ op: z.literal('remove'), id: itemIdSchema }),
]);

export const planOperationsSchema: z.ZodType<PlanOperation[]> = z
  .array(planOperationSchema)
  .min(1, 'A proposal needs at least one operation.')
  .max(
    PLAN_LIMITS.operations,
    `A proposal holds at most ${String(PLAN_LIMITS.operations)} operations.`,
  );

/**
 * An operation as a proposal keeps it, after Nautink checked it: a new item has its id (and a diagram
 * its file), and a change holds the whole item as it will be.
 */
export type ProposalOperation =
  { op: 'add'; item: PlanItem } | { op: 'change'; item: PlanItem } | { op: 'remove'; id: string };

export const proposalOperationSchema: z.ZodType<ProposalOperation> = z.discriminatedUnion('op', [
  z.object({ op: z.literal('add'), item: planItemSchema }),
  z.object({ op: z.literal('change'), item: planItemSchema }),
  z.object({ op: z.literal('remove'), id: itemIdSchema }),
]);

/** The id of the item an operation touches. */
export function operationItemId(operation: ProposalOperation): string {
  return operation.op === 'remove' ? operation.id : operation.item.id;
}

export type ProposalStatus = 'pending' | 'accepted' | 'rejected' | 'partly';

export const proposalStatusSchema: z.ZodType<ProposalStatus> = z.enum([
  'pending',
  'accepted',
  'rejected',
  'partly',
]);

const MAX_AGENT_NAME: number = 80;
const MAX_SUMMARY: number = 500;

/** `POST /api/plans/<slug>/proposals`. */
export interface ProposeRequest {
  /** Who sends it, shown on the review bar, such as `Claude Code`. */
  agent: string;
  /** One line on what the proposal does. */
  summary: string;
  operations: PlanOperation[];
}

export const proposeRequestSchema: z.ZodType<ProposeRequest> = z.object({
  agent: z.string().min(1).max(MAX_AGENT_NAME),
  summary: z.string().max(MAX_SUMMARY),
  operations: planOperationsSchema,
});

/** A proposal as the server keeps it. */
export interface Proposal {
  id: string;
  slug: string;
  agent: string;
  summary: string;
  operations: ProposalOperation[];
  status: ProposalStatus;
  /** The ids of the items the accepted operations added, changed or removed. */
  acceptedIds: string[];
  createdAt: number;
}

export const proposalSchema: z.ZodType<Proposal> = z.object({
  id: z.string(),
  slug: z.string(),
  agent: z.string(),
  summary: z.string(),
  operations: z.array(proposalOperationSchema),
  status: proposalStatusSchema,
  acceptedIds: z.array(z.string()),
  createdAt: z.number(),
});

/** `POST /api/plans/<slug>/proposals/<id>/decision`: the indexes of the operations to accept. */
export interface ProposalDecision {
  accept: number[];
}

export const proposalDecisionSchema: z.ZodType<ProposalDecision> = z.object({
  accept: z.array(z.int().nonnegative()),
});

/** `GET /api/plans/<slug>/proposals`: the proposals still waiting for the user. */
export interface ProposalListResponse {
  proposals: Proposal[];
}

export const proposalListResponseSchema: z.ZodType<ProposalListResponse> = z.object({
  proposals: z.array(proposalSchema),
});

/** The URL of a plan's proposals, or of one of them. */
export function proposalsUrl(slug: string, id?: string): string {
  const base: string = `/api/plans/${encodeURIComponent(slug)}/proposals`;
  return id === undefined ? base : `${base}/${encodeURIComponent(id)}`;
}
