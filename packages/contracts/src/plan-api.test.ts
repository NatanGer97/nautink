import { describe, expect, it } from 'vitest';

import { planListResponseSchema, planReadResponseSchema, planUrl } from './plan-api.ts';

describe('plan API schemas', () => {
  it('accepts a plan list with a readable and a broken plan', () => {
    const list = {
      folder: '/work/app',
      plans: [
        { slug: 'team', title: 'Team', phase: 'design', status: 'draft', error: null },
        { slug: 'broken', title: null, phase: null, status: null, error: 'plan.md:1: …' },
      ],
    };
    expect(planListResponseSchema.parse(list)).toEqual(list);
  });

  it('accepts a read plan and refuses a bad item id', () => {
    const response = {
      plan: {
        slug: 'team',
        meta: {
          title: 'Team',
          source: 'idea',
          phases: ['tasks'],
          phase: 'tasks',
          status: 'draft',
          agent: 'claude',
        },
        items: [{ kind: 'note', id: 'n1', tag: 'idea', text: 'x', source: null }],
        layout: { frames: {}, items: { n1: { x: 0, y: 0 } } },
      },
      locations: { n1: { file: 'brainstorm.md', line: 2 } },
      newIds: [],
      problems: [{ severity: 'warning', file: 'brainstorm.md', line: 2, message: 'New item' }],
    };
    expect(planReadResponseSchema.parse(response)).toEqual(response);
    expect(planReadResponseSchema.safeParse({ ...response, newIds: ['N1'] }).success).toBe(false);
  });

  it('builds a plan URL', () => {
    expect(planUrl('acme-214')).toBe('/api/plans/acme-214');
  });
});
