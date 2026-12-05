import { describe, expect, it } from 'vitest';

import {
  AGENT_HEADERS,
  createPlanRequestSchema,
  planEventSchema,
  serverFileSchema,
  trustStateSchema,
} from './plan-events.ts';
import {
  PLAN_LIMITS,
  operationItemId,
  planOperationsSchema,
  proposalSchema,
  proposalsUrl,
  proposeRequestSchema,
} from './plan-proposal.ts';

import type { Proposal } from './plan-proposal.ts';

const PROPOSAL: Proposal = {
  id: 'p1',
  slug: 'team-workspaces',
  agent: 'claude-code',
  summary: 'One risk',
  operations: [
    { op: 'add', item: { kind: 'note', id: 'n3', tag: 'risk', text: 'Cost', source: null } },
    { op: 'remove', id: 'o2' },
  ],
  status: 'pending',
  acceptedIds: [],
  createdAt: 1,
};

describe('plan proposals', () => {
  it('reads operations, and limits how many a proposal holds', () => {
    const add = { op: 'add', item: { kind: 'note', text: 'x', extra: 1 } };
    expect(planOperationsSchema.parse([add])).toEqual([add]);
    expect(planOperationsSchema.safeParse([]).error?.issues[0]?.message).toBe(
      'A proposal needs at least one operation.',
    );
    const many: unknown[] = Array.from({ length: PLAN_LIMITS.operations + 1 }, () => add);
    expect(planOperationsSchema.safeParse(many).error?.issues[0]?.message).toBe(
      'A proposal holds at most 200 operations.',
    );
    expect(planOperationsSchema.safeParse([{ op: 'change', id: 'Bad Id', set: {} }]).success).toBe(
      false,
    );
  });

  it('reads a proposal and its request, and names the item each operation touches', () => {
    expect(proposalSchema.parse(PROPOSAL)).toEqual(PROPOSAL);
    expect(PROPOSAL.operations.map(operationItemId)).toEqual(['n3', 'o2']);
    const request = { agent: '', summary: 's', operations: [{ op: 'remove', id: 'o2' }] };
    expect(proposeRequestSchema.safeParse(request).success).toBe(false);
  });

  it('builds the proposal URLs', () => {
    expect(proposalsUrl('team-workspaces')).toBe('/api/plans/team-workspaces/proposals');
    expect(proposalsUrl('team-workspaces', 'a b')).toBe(
      '/api/plans/team-workspaces/proposals/a%20b',
    );
  });
});

describe('plan events', () => {
  it('reads each event, the trust state, a new plan and the server file', () => {
    expect(planEventSchema.parse({ type: 'proposal', proposal: PROPOSAL })).toMatchObject({
      type: 'proposal',
    });
    expect(planEventSchema.parse({ type: 'open-plan', slug: 'a' })).toEqual({
      type: 'open-plan',
      slug: 'a',
    });
    expect(trustStateSchema.parse({ trusted: ['/r'], pending: [] })).toEqual({
      trusted: ['/r'],
      pending: [],
    });
    const plan = { slug: 'a', title: 'A', source: 'idea', phases: ['tasks'], agent: 'codex' };
    expect(createPlanRequestSchema.parse(plan)).toEqual(plan);
    expect(createPlanRequestSchema.safeParse({ ...plan, source: 'two words' }).success).toBe(false);
    expect(serverFileSchema.safeParse({ pid: 1, port: 2, token: '', version: 1 }).success).toBe(
      false,
    );
    expect(AGENT_HEADERS.cwd).toBe('x-nautink-cwd');
  });
});
