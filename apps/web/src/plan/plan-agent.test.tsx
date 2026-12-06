import { encodeSseEvent } from '@nautink/contracts/sse';
import { Toaster } from '@nautink/ui/components/sonner';
import { TooltipProvider } from '@nautink/ui/components/tooltip';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PlanAgentHost } from './plan-agent-host.tsx';
import { handlePlanEvent, runPlanEvents } from './plan-agent-runtime.ts';
import { firstProposal, usePlanAgentStore } from './plan-agent-store.ts';
import { makePlan, makeReadResponse } from './plan-fixtures.ts';
import { planFlow } from './plan-layout.ts';
import { describeOperation, markFlow, reviewedPlan } from './plan-review.ts';
import { usePlanStore } from './plan-store.ts';
import { PlanView } from './plan-view.tsx';

import type { PlanEvent, TrustState } from '@nautink/contracts/plan-events';
import type { Proposal } from '@nautink/contracts/plan-proposal';
import type { MockInstance } from 'vitest';

const PROPOSAL: Proposal = {
  id: 'p1',
  slug: 'team-workspaces',
  agent: 'claude-code',
  summary: 'Sharpen the risks',
  operations: [
    { op: 'add', item: { kind: 'note', id: 'n3', tag: 'risk', text: 'Seats cost.', source: null } },
    {
      op: 'change',
      item: { kind: 'note', id: 'n2', tag: 'idea', text: 'Invite links by email.', source: null },
    },
    { op: 'remove', id: 'o2' },
  ],
  status: 'pending',
  acceptedIds: [],
  createdAt: 1,
};

const TRUST: TrustState = {
  trusted: [],
  pending: [{ repo: '/home/me/app', agent: 'claude-code', requestedAt: 1 }],
};

interface Call {
  url: string;
  method: string;
  body: unknown;
}

let calls: Call[];
let answers: Map<string, () => Response>;

function json(body: unknown, status: number = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

function events(list: PlanEvent[]): Response {
  return new Response(list.map(encodeSseEvent).join(''));
}

beforeEach(() => {
  calls = [];
  answers = new Map<string, () => Response>([
    ['GET /api/plans/trust', (): Response => json(TRUST)],
    ['POST /api/plans/trust', (): Response => json({ trusted: ['/home/me/app'], pending: [] })],
    ['GET /api/plans/team-workspaces/proposals', (): Response => json({ proposals: [PROPOSAL] })],
    ['POST /api/plans/team-workspaces/proposals/p1/decision', (): Response => json(PROPOSAL)],
    ['GET /api/plans/team-workspaces', (): Response => json(makeReadResponse())],
    ['GET /api/folder', (): Response => json({ folder: '/home/me/app' })],
    ['GET /api/files', (): Response => json({ folder: '/home/me/app', files: [] })],
    ['GET /api/plans/events', (): Response => events([])],
    ['GET /api/plans/team-workspaces/questions', (): Response => json({ questions: [] })],
    ['GET /api/plans/team-workspaces/activity', (): Response => json({ activity: [] })],
  ]);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method: string = init.method ?? 'GET';
      calls.push({
        url,
        method,
        body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      });
      const answer: (() => Response) | undefined = answers.get(`${method} ${url}`);
      return Promise.resolve(answer === undefined ? json({ error: `No ${url}` }, 404) : answer());
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Runs the stream loop for `rounds` rounds and returns each wait before the next one. */
async function runRounds(rounds: number): Promise<number[]> {
  const controller: AbortController = new AbortController();
  const waits: number[] = [];
  await runPlanEvents(controller.signal, async (ms: number) => {
    waits.push(ms);
    if (waits.length >= rounds) {
      controller.abort();
    }
    await Promise.resolve();
  });
  return waits;
}

/** Error toasts, spied: `setup.ts` loads sonner before this file could mock it. */
function spyErrors(): MockInstance<typeof toast.error> {
  return vi.spyOn(toast, 'error');
}

describe('reviewing a proposal on the plan', () => {
  it('shows added, changed and removed items and describes each change', () => {
    const plan = makePlan();
    const reviewed = reviewedPlan(plan, PROPOSAL);
    expect(reviewed.plan.items.find((item) => item.id === 'n2')).toMatchObject({
      text: 'Invite links by email.',
    });
    expect([...reviewed.marks]).toEqual([
      ['n3', 'added'],
      ['n2', 'changed'],
      ['o2', 'removed'],
    ]);
    const nodes = markFlow(planFlow(reviewed.plan), reviewed.marks).nodes;
    expect(nodes.find((node) => node.id === 'n3')?.data).toMatchObject({ review: 'added' });
    expect(reviewedPlan(plan, undefined).marks.size).toBe(0);
    expect(PROPOSAL.operations.map((operation) => describeOperation(operation, plan))).toEqual([
      'Add note n3: Seats cost.',
      'Change note n2: Invite links by email.',
      'Remove option o2: One schema each',
    ]);
    expect(describeOperation({ op: 'remove', id: 'zz' }, plan)).toBe('Remove item zz');
    expect(firstProposal([PROPOSAL], 'other')).toBeUndefined();
  });

  it('accepts the checked changes with Enter, and rejects with Esc', async () => {
    const user = userEvent.setup();
    await usePlanStore.getState().openPlan('team-workspaces');
    render(
      <TooltipProvider>
        <PlanView />
      </TooltipProvider>,
    );
    const bar = await screen.findByRole('region', { name: 'Proposed changes' });
    expect(within(bar).getByText(/proposes 3 changes: Sharpen the risks/)).toBeTruthy();
    expect(document.querySelectorAll('[data-review]')).toHaveLength(3);
    await user.click(within(bar).getByRole('checkbox', { name: /Remove option o2/ }));
    expect(within(bar).getByRole('button', { name: /Accept 2 changes/ })).toBeTruthy();
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Proposed changes' })).toBeNull();
    });
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({ accept: [0, 1] });
    act(() => {
      usePlanAgentStore.getState().proposalArrived(PROPOSAL);
    });
    await screen.findByRole('region', { name: 'Proposed changes' });
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(calls.filter((call) => call.method === 'POST').at(-1)?.body).toEqual({ accept: [] });
    });
  });

  it('keeps the proposal and says why when the decision fails', async () => {
    const errors: MockInstance<typeof toast.error> = spyErrors();
    answers.set('POST /api/plans/team-workspaces/proposals/p1/decision', () =>
      json({ error: 'Fix the errors first.' }, 409),
    );
    answers.set('GET /api/plans/team-workspaces/proposals', (): Response =>
      json({ error: 'gone' }, 500),
    );
    await usePlanAgentStore.getState().loadProposals('team-workspaces');
    expect(errors).toHaveBeenCalledWith(
      expect.stringMatching(/^Could not read the proposals for this plan\./),
      expect.anything(),
    );
    usePlanAgentStore.getState().proposalArrived(PROPOSAL);
    usePlanAgentStore.getState().proposalArrived(PROPOSAL);
    await usePlanAgentStore.getState().decide(PROPOSAL, [0]);
    expect(usePlanAgentStore.getState().proposals).toHaveLength(1);
    expect(errors).toHaveBeenLastCalledWith(
      expect.stringMatching(/^Could not save your decision\. .*Fix the errors first\./),
      expect.anything(),
    );
  });
});

describe('plan events', () => {
  it('asks whether the agent may plan in the repo, and sends the answer', async () => {
    const user = userEvent.setup();
    render(<PlanAgentHost />);
    const dialog = await screen.findByRole('alertdialog', { name: 'Let claude-code plan here?' });
    expect(within(dialog).getByText('/home/me/app')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Allow' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
      repo: '/home/me/app',
      isAllowed: true,
    });
  });

  it('refuses a repo, and reports a trust failure', async () => {
    const errors: MockInstance<typeof toast.error> = spyErrors();
    const user = userEvent.setup();
    render(<PlanAgentHost />);
    await user.click(await screen.findByRole('button', { name: 'Don’t allow' }));
    expect(calls.find((call) => call.method === 'POST')?.body).toMatchObject({ isAllowed: false });
    answers.set('GET /api/plans/trust', (): Response => json({ error: 'down' }, 500));
    await usePlanAgentStore.getState().loadTrust();
    expect(errors).toHaveBeenCalledWith(
      expect.stringMatching(/^Could not read or save which repos/),
      expect.anything(),
    );
  });

  it('follows the stream: proposals, decisions, trust and plans to open', async () => {
    answers.set('GET /api/plans/events', () =>
      events([
        { type: 'proposal', proposal: PROPOSAL },
        { type: 'trust-request', request: TRUST.pending[0]! },
        { type: 'trust-decided', repo: '/home/me/app', isAllowed: true },
        { type: 'open-plan', slug: 'team-workspaces' },
      ]),
    );
    render(<Toaster />);
    expect(await runRounds(1)).toEqual([1000]);
    expect(usePlanAgentStore.getState().proposals).toEqual([PROPOSAL]);
    expect(
      await screen.findByText('claude-code proposed changes to the plan team-workspaces.'),
    ).toBeTruthy();
    await waitFor(() => {
      expect(usePlanStore.getState().openSlug).toBe('team-workspaces');
    });
    handlePlanEvent({ type: 'proposal-decided', proposal: PROPOSAL });
    expect(usePlanAgentStore.getState().proposals).toEqual([]);
    handlePlanEvent({ type: 'proposal', proposal: PROPOSAL });
    expect(screen.getAllByText(/proposed changes to the plan/)).toHaveLength(1);
    handlePlanEvent({ type: 'trust-decided', repo: '/r', isAllowed: false });
  });

  it('opens the plan from the notice', async () => {
    const user = userEvent.setup();
    render(<Toaster />);
    handlePlanEvent({ type: 'proposal', proposal: PROPOSAL });
    await user.click(await screen.findByRole('button', { name: 'Review' }));
    await waitFor(() => {
      expect(usePlanStore.getState().openSlug).toBe('team-workspaces');
    });
  });

  it('follows the stream again, quietly and less often, while the server is away', async () => {
    const errors: MockInstance<typeof toast.error> = spyErrors();
    answers.set('GET /api/plans/events', (): Response => json({ error: 'No events.' }, 500));
    expect(await runRounds(2)).toEqual([1000, 1000]);
    answers.set('GET /api/plans/trust', (): Response => json({ error: 'No server.' }, 502));
    expect(await runRounds(6)).toEqual([2000, 4000, 8000, 16_000, 30_000, 30_000]);
    expect(errors).not.toHaveBeenCalled();
    const trustCalls = (): number => calls.filter((call) => call.url === '/api/plans/trust').length;
    const before: number = trustCalls();
    const controller: AbortController = new AbortController();
    const running: Promise<void> = runPlanEvents(controller.signal);
    await waitFor(() => {
      expect(trustCalls()).toBe(before + 1);
    });
    controller.abort();
    await running;
  });
});
