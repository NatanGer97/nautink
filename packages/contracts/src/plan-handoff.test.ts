import { describe, expect, it } from 'vitest';

import { handoffAskSchema, handoffPreviewSchema, handoffRequestSchema } from './plan-handoff.ts';

describe('plan handoff', () => {
  it('reads a request, a preview and an agent ask', () => {
    expect(handoffRequestSchema.parse({ destination: 'github' })).toEqual({
      destination: 'github',
      isConfirmed: false,
    });
    expect(handoffRequestSchema.safeParse({ destination: 'jira' }).success).toBe(false);
    const preview = {
      tasks: [{ key: 'T1', title: 'a', assignee: null, dependsOn: [], prompt: 'p' }],
      gaps: [],
      files: [{ path: 'docs/plans/a.md', action: 'create', destination: 'plan-file' }],
    };
    expect(handoffPreviewSchema.parse(preview)).toEqual(preview);
    expect(
      handoffAskSchema.parse({ id: 'h', slug: 'a', status: 'pending', result: null }),
    ).toMatchObject({
      status: 'pending',
    });
  });
});
