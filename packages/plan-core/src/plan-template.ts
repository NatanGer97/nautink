import { applyOperations } from './apply-operations.ts';
import { readPlan } from './read-plan.ts';
import { renderFrontMatter } from './render-items.ts';
import { writePlanChanges } from './write-plan.ts';

import type { PlanReadResult } from './read-plan.ts';
import type { Plan, PlanPhase } from '@nautink/contracts/plan';
import type { CreatePlanRequest } from '@nautink/contracts/plan-events';
import type { PlanOperation } from '@nautink/contracts/plan-proposal';

// A new plan's files (PRD-plan-canvas §7.1): `plan.md` with its front matter and the empty sections
// of the plan document that its phases fill in. Brainstorm, options and tasks start empty; their
// files appear with their first item.

/** The plan document's sections, and the phases that need each. */
const STARTER_SECTIONS: readonly { heading: string; phases: readonly PlanPhase[] }[] = [
  { heading: 'Problem', phases: ['brainstorm', 'options', 'design', 'tasks', 'handoff'] },
  { heading: 'Decision', phases: ['options', 'design'] },
  { heading: 'Design', phases: ['design'] },
  { heading: 'Out of scope', phases: ['tasks', 'handoff'] },
];

function starterSections(phases: readonly PlanPhase[]): PlanOperation[] {
  return STARTER_SECTIONS.filter((section) =>
    section.phases.some((phase: PlanPhase) => phases.includes(phase)),
  ).map((section) => ({
    op: 'add' as const,
    item: { kind: 'section', heading: section.heading, markdown: '' },
  }));
}

function planMd(request: CreatePlanRequest): string {
  const meta: string[] = renderFrontMatter({
    title: request.title,
    source: request.source,
    phases: request.phases,
    phase: request.phases[0] ?? 'brainstorm',
    status: 'draft',
    agent: request.agent,
  });
  return `${meta.join('\n')}\n\n# ${request.title}\n`;
}

/** The files of a new plan folder, by name. */
export function starterPlanFiles(request: CreatePlanRequest): Map<string, string> {
  const base: Map<string, string> = new Map<string, string>([['plan.md', planMd(request)]]);
  const read: PlanReadResult = readPlan(request.slug, base);
  const after: Plan = applyOperations(read.plan, starterSections(request.phases)).plan;
  const changes: [string, string | null][] = [...writePlanChanges(base, read, after)];
  return new Map<string, string>([
    ...base,
    ...changes.flatMap(([name, text]): [string, string][] => (text === null ? [] : [[name, text]])),
  ]);
}
