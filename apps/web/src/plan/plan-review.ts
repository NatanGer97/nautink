import { operationItemId } from '@nautink/contracts/plan-proposal';

import type { PlanFlow, PlanFlowNode } from './plan-layout.ts';
import type { Plan, PlanItem } from '@nautink/contracts/plan';
import type { Proposal, ProposalOperation } from '@nautink/contracts/plan-proposal';

// A proposal shown on the plan before the user decides (PRD-plan-canvas §7.3): added items dashed
// green, changed items in their new version, removed items struck out.

export type ReviewMark = 'added' | 'changed' | 'removed';

export interface ReviewedPlan {
  plan: Plan;
  marks: ReadonlyMap<string, ReviewMark>;
}

const MARKS: Readonly<Record<ProposalOperation['op'], ReviewMark>> = {
  add: 'added',
  change: 'changed',
  remove: 'removed',
};

function applyForReview(items: readonly PlanItem[], operation: ProposalOperation): PlanItem[] {
  if (operation.op === 'add') {
    return [...items, operation.item];
  }
  if (operation.op === 'change') {
    const changed: PlanItem = operation.item;
    return items.map((item: PlanItem) => (item.id === changed.id ? changed : item));
  }
  return [...items];
}

/** The plan as it would be after the proposal, with what each operation touches marked. */
export function reviewedPlan(plan: Plan, proposal: Proposal | undefined): ReviewedPlan {
  if (proposal === undefined) {
    return { plan, marks: new Map<string, ReviewMark>() };
  }
  const items: PlanItem[] = proposal.operations.reduce(applyForReview, [...plan.items]);
  const marks: Map<string, ReviewMark> = new Map<string, ReviewMark>(
    proposal.operations.map((operation: ProposalOperation) => [
      operationItemId(operation),
      MARKS[operation.op],
    ]),
  );
  return { plan: { ...plan, items }, marks };
}

/** Puts each item's review mark on its node. */
export function markFlow(flow: PlanFlow, marks: ReadonlyMap<string, ReviewMark>): PlanFlow {
  if (marks.size === 0) {
    return flow;
  }
  const nodes: PlanFlowNode[] = flow.nodes.map((node: PlanFlowNode) => {
    const mark: ReviewMark | undefined = marks.get(node.id);
    return mark === undefined || node.type === 'frame'
      ? node
      : { ...node, data: { ...node.data, review: mark } };
  });
  return { ...flow, nodes };
}

/** A line describing one operation, for the review bar. */
export function describeOperation(operation: ProposalOperation, plan: Plan): string {
  const id: string = operationItemId(operation);
  const item: PlanItem | undefined =
    operation.op === 'remove'
      ? plan.items.find((entry: PlanItem) => entry.id === id)
      : operation.item;
  const verb: string = { add: 'Add', change: 'Change', remove: 'Remove' }[operation.op];
  return `${verb} ${item?.kind ?? 'item'} ${id}${item === undefined ? '' : `: ${itemLabel(item)}`}`;
}

/** A short label for an item: its title, heading or text. */
export function itemLabel(item: PlanItem): string {
  switch (item.kind) {
    case 'note':
    case 'question':
      return item.text;
    case 'section':
      return item.heading;
    default:
      return item.title;
  }
}
