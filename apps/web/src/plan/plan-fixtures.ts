import type { Plan, PlanItem } from '@nautink/contracts/plan';
import type { PlanReadResponse } from '@nautink/contracts/plan-api';

// A small plan with one item of each kind, for the plan tests.

export const PLAN_ITEMS: PlanItem[] = [
  { kind: 'section', id: 's1', heading: 'Goal', markdown: 'Let teams share diagrams.' },
  { kind: 'note', id: 'n1', tag: 'risk', text: 'Sharing leaks data.', source: 'src/share.ts' },
  { kind: 'note', id: 'n2', tag: 'idea', text: 'Invite links.', source: null },
  { kind: 'question', id: 'q1', text: 'Who can invite?', choices: ['Owners', 'All'], answer: null },
  { kind: 'question', id: 'q2', text: 'Per seat?', choices: [], answer: 'Yes, per seat.' },
  {
    kind: 'option',
    decision: null,
    id: 'o1',
    group: 'Tenancy',
    title: 'Row-level tenancy',
    status: 'chosen',
    pros: ['Cheap'],
    cons: ['Easy to leak'],
  },
  {
    kind: 'option',
    decision: null,
    id: 'o2',
    group: null,
    title: 'One schema each',
    status: 'rejected',
    pros: [],
    cons: [],
  },
  {
    kind: 'diagram',
    id: 'd1',
    title: 'Today',
    code: 'flowchart LR\n  A --> B',
    diagramKind: 'current',
    file: 'current.mmd',
  },
  {
    kind: 'task',
    id: 't1',
    key: 'T1',
    title: 'Add workspaces table',
    dependsOn: [],
    assignee: 'claude',
    touches: ['db/schema.ts'],
    acceptance: 'The table exists.',
  },
  {
    kind: 'task',
    id: 't2',
    key: 'T2',
    title: 'Invite flow',
    dependsOn: ['T1', 'T9'],
    assignee: null,
    touches: [],
    acceptance: '',
  },
];

export function makePlan(overrides: Partial<Plan> = {}): Plan {
  return {
    slug: 'team-workspaces',
    meta: {
      title: 'Team workspaces',
      source: 'idea',
      phases: ['brainstorm', 'options', 'design', 'tasks'],
      phase: 'design',
      status: 'draft',
      agent: 'claude',
    },
    items: PLAN_ITEMS,
    layout: { frames: {}, items: {} },
    ...overrides,
  };
}

export function makeReadResponse(plan: Plan = makePlan()): PlanReadResponse {
  return {
    plan,
    locations: {},
    newIds: [],
    problems: [{ severity: 'warning', file: 'tasks.md', line: 9, message: 'T9 is not a task.' }],
  };
}
