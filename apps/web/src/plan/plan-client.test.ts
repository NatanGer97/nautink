import { describe, expect, it, vi } from 'vitest';

import { fetchPlan, fetchPlanList } from './plan-client.ts';
import { makeReadResponse } from './plan-fixtures.ts';

import type { FetchLike } from '../lib/api-json.ts';

function answer(body: unknown, status: number = 200): FetchLike {
  return vi.fn<FetchLike>(async () =>
    Promise.resolve(new Response(JSON.stringify(body), { status })),
  );
}

describe('plan client', () => {
  it('lists plans and reads one by slug', async () => {
    const list = { folder: '/p', plans: [] };
    expect(await fetchPlanList(answer(list))).toEqual(list);
    const read = answer(makeReadResponse());
    expect((await fetchPlan('team-workspaces', read)).plan.meta.title).toBe('Team workspaces');
    expect(vi.mocked(read).mock.calls[0]?.[0]).toBe('/api/plans/team-workspaces');
  });

  it('shows the server’s error, and refuses an answer of the wrong shape', async () => {
    await expect(fetchPlan('nope', answer({ error: 'Plan not found: nope' }, 404))).rejects.toThrow(
      'Plan not found: nope',
    );
    await expect(fetchPlanList(answer({ folder: '/p' }))).rejects.toThrow();
  });
});
