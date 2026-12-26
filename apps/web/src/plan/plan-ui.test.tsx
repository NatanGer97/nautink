import { TooltipProvider } from '@nautink/ui/components/tooltip';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReactFlowProvider } from '@xyflow/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { makePlan, makeReadResponse, PLAN_ITEMS } from './plan-fixtures.ts';
import { PlanViewHost } from './plan-lazy.tsx';
import { PlanList } from './plan-list.tsx';
import { ItemCard } from './plan-nodes.tsx';
import { usePlanStore } from './plan-store.ts';
import { PlanView } from './plan-view.tsx';

import type { PlanItem } from '@nautink/contracts/plan';
import type { PlanListEntry } from '@nautink/contracts/plan-api';

const PLANS: PlanListEntry[] = [
  {
    slug: 'team-workspaces',
    title: 'Team workspaces',
    phase: 'design',
    status: 'draft',
    error: null,
  },
  {
    slug: 'broken',
    title: null,
    phase: null,
    status: null,
    error: 'plan.md:1: plan.md must start with front matter (a "---" line).',
  },
];

function json(body: unknown, status: number = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

function serve(url: string): Response {
  if (url === '/api/plans') {
    return json({ folder: '/p', plans: PLANS });
  }
  return url === '/api/plans/team-workspaces'
    ? json(makeReadResponse())
    : json({ error: 'Plan not found: broken' }, 404);
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => Promise.resolve(serve(url))),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('plan list', () => {
  it('lists the folder’s plans and opens one on the canvas', async () => {
    const user = userEvent.setup();
    render(
      <TooltipProvider>
        <PlanList folder="/p" />
        <PlanViewHost>
          <p>Diagram canvas</p>
        </PlanViewHost>
      </TooltipProvider>,
    );
    const list = await screen.findByRole('list', { name: 'Plans' });
    expect(within(list).getByText(/must start with front matter/)).toBeTruthy();
    expect(screen.getByText('Diagram canvas')).toBeTruthy();
    await user.click(within(list).getByRole('button', { name: /Team workspaces/ }));
    expect(await screen.findByRole('main', { name: 'Plan' })).toBeTruthy();
    expect(screen.queryByText('Diagram canvas')).toBeNull();
    expect(within(list).getByRole('button', { name: /Team workspaces/ }).ariaCurrent).toBe('true');
  });

  it('shows why the plans cannot be listed, and only New plan when there are none', async () => {
    usePlanStore.setState({ listError: 'No project folder is chosen.' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.resolve(json({ error: 'No project folder is chosen.' }, 400))),
    );
    const { container } = render(<PlanList folder="/p" />);
    expect(await screen.findByText('No project folder is chosen.')).toBeTruthy();
    act(() => {
      usePlanStore.setState({ listError: null, plans: [] });
    });
    expect(container.textContent).toBe('New plan');
  });
});

describe('plan view', () => {
  it('shows the plan’s header, frames, items and problems, and closes', async () => {
    const user = userEvent.setup();
    await usePlanStore.getState().openPlan('team-workspaces');
    render(
      <TooltipProvider>
        <PlanView />
      </TooltipProvider>,
    );
    const header = screen.getByRole('banner');
    expect(within(header).getByRole('heading', { name: 'Team workspaces' })).toBeTruthy();
    expect(within(header).getByText('draft · idea')).toBeTruthy();
    const phases = within(header).getByRole('navigation', { name: 'Phases' });
    expect(within(phases).getByRole('button', { current: 'step' }).textContent).toBe('Design');
    expect(within(header).getByText('1 problem')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Design frame' })).toBeTruthy();
    expect(screen.getByText('Current phase')).toBeTruthy();
    expect(screen.getByText('Add workspaces table')).toBeTruthy();
    const problems = screen.getByRole('list', { name: 'Plan problems' });
    expect(within(problems).getByText('T9 is not a task.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Close plan' }));
    expect(usePlanStore.getState().openSlug).toBeNull();
  });

  it('says it is reading, then why the plan cannot be read', async () => {
    usePlanStore.setState({ openSlug: 'broken', status: 'loading' });
    render(<PlanView />);
    expect(screen.getByRole('status').textContent).toBe('Reading the plan…');
    expect(screen.getByRole('heading', { name: 'broken' })).toBeTruthy();
    await act(async () => usePlanStore.getState().openPlan('broken'));
    expect(screen.getByRole('alert').textContent).toBe(
      'Could not read this plan. Plan not found: broken',
    );
  });

  it('counts more than one problem', () => {
    const response = makeReadResponse(makePlan({ items: [] }));
    usePlanStore.setState({
      openSlug: 'team-workspaces',
      status: 'ready',
      result: { ...response, problems: [...response.problems, ...response.problems] },
    });
    render(
      <TooltipProvider>
        <PlanView />
      </TooltipProvider>,
    );
    expect(screen.getByText('2 problems')).toBeTruthy();
  });
});

describe('item cards', () => {
  function renderItem(item: PlanItem): HTMLElement {
    const { container } = render(
      <ReactFlowProvider>
        <ItemCard item={item} />
      </ReactFlowProvider>,
    );
    const card: Element | null = container.querySelector(`[data-kind="${item.kind}"]`);
    if (!(card instanceof HTMLElement)) {
      throw new Error(`No ${item.kind} card`);
    }
    return card;
  }

  it('shows each kind of item', async () => {
    const byId = new Map(PLAN_ITEMS.map((item: PlanItem) => [item.id, item]));
    const item = (id: string): PlanItem => {
      const found: PlanItem | undefined = byId.get(id);
      if (found === undefined) {
        throw new Error(id);
      }
      return found;
    };
    expect(renderItem(item('n1')).textContent).toContain('Risk');
    expect(renderItem(item('q1')).textContent).toContain('Owners · All');
    expect(renderItem(item('q2')).textContent).toContain('Yes, per seat.');
    expect(renderItem(item('o1')).textContent).toContain('− Easy to leak');
    expect(renderItem(item('t2')).textContent).toContain('Unassigned');
    expect(renderItem(item('s1')).textContent).toContain('Let teams share diagrams.');
    const diagram: HTMLElement = renderItem(item('d1'));
    expect(diagram.textContent).toContain('Today');
    await waitFor(() => {
      expect(diagram.querySelector('svg')).not.toBeNull();
    });
  });
});
