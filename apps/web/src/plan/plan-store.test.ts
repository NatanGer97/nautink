import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { makePlan, makeReadResponse } from './plan-fixtures.ts';
import { usePlanStore } from './plan-store.ts';

import type { PlanListEntry, PlanReadResponse } from '@nautink/contracts/plan-api';

// `tests/setup.ts` loads the store first, so the client cannot be mocked as a module; the tests
// answer its requests instead.
const fetchPlanList = vi.fn<() => Promise<unknown>>();
const fetchPlan = vi.fn<(slug: string) => Promise<unknown>>();

async function answerFetch(url: string): Promise<Response> {
  try {
    const body: unknown =
      url === '/api/plans' ? await fetchPlanList() : await fetchPlan(url.split('/').at(-1) ?? '');
    return new Response(JSON.stringify(body), { status: 200 });
  } catch (err) {
    const error: string = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ error }), { status: 400 });
  }
}

const ENTRY: PlanListEntry = {
  slug: 'team-workspaces',
  title: 'Team workspaces',
  phase: 'design',
  status: 'draft',
  error: null,
};

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(answerFetch));
  vi.mocked(fetchPlanList).mockResolvedValue({ folder: '/p', plans: [ENTRY] });
  vi.mocked(fetchPlan).mockResolvedValue(makeReadResponse());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe('plan store', () => {
  it('loads the list, and keeps the error when it cannot', async () => {
    await usePlanStore.getState().loadPlans();
    expect(usePlanStore.getState().plans).toEqual([ENTRY]);
    vi.mocked(fetchPlanList).mockRejectedValue(new Error('No project folder is chosen.'));
    await usePlanStore.getState().loadPlans();
    expect(usePlanStore.getState().listError).toBe('No project folder is chosen.');
  });

  it('opens and closes a plan', async () => {
    const opening: Promise<void> = usePlanStore.getState().openPlan('team-workspaces');
    expect(usePlanStore.getState()).toMatchObject({
      openSlug: 'team-workspaces',
      status: 'loading',
    });
    await opening;
    expect(usePlanStore.getState().status).toBe('ready');
    expect(usePlanStore.getState().result?.plan.slug).toBe('team-workspaces');
    usePlanStore.getState().closePlan();
    expect(usePlanStore.getState()).toMatchObject({ openSlug: null, status: 'idle', result: null });
  });

  it('shows why a plan cannot be read', async () => {
    vi.mocked(fetchPlan).mockRejectedValue(new Error('plan.md:1: broken'));
    await usePlanStore.getState().openPlan('broken');
    expect(usePlanStore.getState()).toMatchObject({ status: 'error', error: 'plan.md:1: broken' });
  });

  it('drops an answer for a plan that is no longer open', async () => {
    let finish: (value: unknown) => void = () => undefined;
    vi.mocked(fetchPlan).mockReturnValueOnce(
      new Promise<unknown>((resolve) => {
        finish = resolve;
      }),
    );
    const first: Promise<void> = usePlanStore.getState().openPlan('first');
    usePlanStore.getState().closePlan();
    finish(makeReadResponse());
    await first;
    expect(usePlanStore.getState().result).toBeNull();
    vi.mocked(fetchPlan).mockRejectedValueOnce(new Error('late'));
    const second: Promise<void> = usePlanStore.getState().openPlan('second');
    usePlanStore.getState().closePlan();
    await second;
    expect(usePlanStore.getState().error).toBeNull();
  });

  it('re-reads the list and the open plan when one of its files changes', async () => {
    await usePlanStore.getState().fileChanged('docs/plan/team-workspaces/tasks.md');
    expect(fetchPlanList).toHaveBeenCalledTimes(1);
    expect(fetchPlan).not.toHaveBeenCalled();
    await usePlanStore.getState().openPlan('team-workspaces');
    const changed: PlanReadResponse = makeReadResponse(makePlan({ items: [] }));
    vi.mocked(fetchPlan).mockResolvedValue(changed);
    await usePlanStore.getState().fileChanged('docs/plan/team-workspaces/tasks.md');
    expect(usePlanStore.getState().result).toEqual(changed);
    await usePlanStore.getState().fileChanged('docs/plan/other/plan.md');
    await usePlanStore.getState().fileChanged('README.md');
    expect(fetchPlan).toHaveBeenCalledTimes(2);
    expect(fetchPlanList).toHaveBeenCalledTimes(3);
  });
});
