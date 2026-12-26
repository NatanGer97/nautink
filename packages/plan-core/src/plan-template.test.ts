import { describe, expect, it } from 'vitest';

import { starterPlanFiles } from './plan-template.ts';
import { readPlan } from './read-plan.ts';

import type { CreatePlanRequest } from '@nautink/contracts/plan-events';

const REQUEST: CreatePlanRequest = {
  slug: 'invites',
  title: 'Invite links',
  source: 'idea',
  phases: ['brainstorm', 'options', 'design', 'tasks', 'handoff'],
  agent: 'claude',
};

describe('a new plan', () => {
  it('starts plan.md with the sections its phases fill in, and reads back clean', () => {
    const files: Map<string, string> = starterPlanFiles(REQUEST);
    expect([...files.keys()]).toEqual(['plan.md']);
    const read = readPlan('invites', files);
    expect(read.problems).toEqual([]);
    expect(read.plan.meta).toMatchObject({
      phase: 'brainstorm',
      status: 'draft',
      title: 'Invite links',
    });
    expect(
      read.plan.items.map((item) => (item.kind === 'section' ? item.heading : item.kind)),
    ).toEqual(['Problem', 'Decision', 'Design', 'Out of scope']);
  });

  it('leaves out the sections no chosen phase needs', () => {
    const files: Map<string, string> = starterPlanFiles({ ...REQUEST, phases: ['tasks'] });
    const read = readPlan('invites', files);
    expect(read.plan.meta.phase).toBe('tasks');
    expect(
      read.plan.items.map((item) => (item.kind === 'section' ? item.heading : item.kind)),
    ).toEqual(['Problem', 'Out of scope']);
  });
});
