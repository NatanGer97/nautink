import { describe, expect, it } from 'vitest';

import {
  itemIdSchema,
  planItemSchema,
  planLayoutFileSchema,
  planMetaSchema,
  planSlugSchema,
} from './plan.ts';

const META = {
  title: 'Team workspaces',
  source: 'idea',
  phases: ['brainstorm', 'design'],
  phase: 'design',
  status: 'draft',
  agent: 'claude',
};

describe('plan schemas', () => {
  it('accepts plan front matter whose phase is one of its phases', () => {
    expect(planMetaSchema.parse(META)).toEqual(META);
    const outside = planMetaSchema.safeParse({ ...META, phase: 'tasks' });
    expect(outside.error?.issues[0]?.message).toBe(
      'The current phase must be one of the plan’s phases.',
    );
    expect(planMetaSchema.safeParse({ ...META, agent: 'gpt' }).success).toBe(false);
  });

  it('checks slugs and item ids', () => {
    expect(planSlugSchema.safeParse('acme-214-team-workspaces').success).toBe(true);
    expect(planSlugSchema.safeParse('-bad').success).toBe(false);
    expect(itemIdSchema.safeParse('s-problem').success).toBe(true);
    expect(itemIdSchema.safeParse('9n').success).toBe(false);
  });

  it('accepts each item kind and rejects an unknown one', () => {
    const items = [
      { kind: 'section', id: 's1', heading: 'Problem', markdown: 'Text' },
      { kind: 'note', id: 'n1', tag: 'risk', text: 'Data loss', source: null },
      { kind: 'question', id: 'q1', text: 'Email?', choices: ['yes'], answer: null },
      {
        kind: 'option',
        id: 'o1',
        group: null,
        title: 'A',
        status: 'chosen',
        decision: 'ADR-1',
        pros: [],
        cons: [],
      },
      {
        kind: 'diagram',
        id: 'd1',
        title: 'Flow',
        code: 'pie',
        diagramKind: 'current',
        file: 'a.mmd',
      },
      {
        kind: 'task',
        id: 't1',
        key: 'T1',
        title: 'Build',
        dependsOn: [],
        assignee: null,
        touches: [],
        acceptance: '',
      },
    ];
    items.forEach((item) => {
      expect(planItemSchema.parse(item)).toEqual(item);
    });
    expect(planItemSchema.safeParse({ kind: 'decision', id: 'dec1' }).success).toBe(false);
  });

  it('reads layout files with integer boxes only', () => {
    const layout = {
      format: 'nautink-layout/1',
      frames: { brainstorm: { x: 0, y: 0, w: 460, h: 240 } },
      items: { n1: { x: 16, y: 44 } },
    };
    expect(planLayoutFileSchema.parse(layout)).toEqual(layout);
    expect(
      planLayoutFileSchema.safeParse({ ...layout, items: { n1: { x: 1.5, y: 0 } } }).success,
    ).toBe(false);
    expect(planLayoutFileSchema.safeParse({ ...layout, zoom: 2 }).success).toBe(false);
  });
});
