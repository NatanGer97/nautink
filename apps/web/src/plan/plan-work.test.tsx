import { Toaster } from '@nautink/ui/components/sonner';
import { TooltipProvider } from '@nautink/ui/components/tooltip';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { proposalCounts } from './plan-agent-panel.tsx';
import { handlePlanEvent } from './plan-agent-runtime.ts';
import { usePlanAgentStore } from './plan-agent-store.ts';
import { makePlan, makeReadResponse } from './plan-fixtures.ts';
import { ItemCard } from './plan-nodes.tsx';
import { usePlanStore } from './plan-store.ts';
import { PlanView } from './plan-view.tsx';
import { usePlanWorkStore } from './plan-work-store.ts';

import type { PlanItem } from '@nautink/contracts/plan';
import type { AgentQuestion, PlanActivity } from '@nautink/contracts/plan-agent';
import type { Proposal } from '@nautink/contracts/plan-proposal';
import type { MockInstance } from 'vitest';

const SLUG: string = 'team-workspaces';
const PLAN: string = `/api/plans/${SLUG}`;

const QUESTION: AgentQuestion = {
  id: 'k1',
  slug: SLUG,
  agent: 'claude',
  text: 'Who invites?',
  choices: ['Owners', 'Everyone'],
  status: 'pending',
  answer: null,
  itemId: null,
  createdAt: 1,
};

const STEP: PlanActivity = {
  id: 'a1',
  slug: SLUG,
  actor: 'claude',
  kind: 'step',
  text: 'Read the sharing code',
  at: 1,
};

const PROPOSAL: Proposal = {
  id: 'p1',
  slug: SLUG,
  agent: 'claude',
  summary: 'Tidy',
  operations: [
    { op: 'add', item: { kind: 'note', id: 'n9', tag: 'idea', text: 'More', source: null } },
    { op: 'remove', id: 'n2' },
  ],
  status: 'pending',
  acceptedIds: [],
  createdAt: 1,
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

beforeEach(() => {
  calls = [];
  answers = new Map<string, () => Response>([
    [`GET ${PLAN}`, (): Response => json(makeReadResponse())],
    [`GET ${PLAN}/proposals`, (): Response => json({ proposals: [] })],
    [`GET ${PLAN}/questions`, (): Response => json({ questions: [QUESTION] })],
    [`GET ${PLAN}/activity`, (): Response => json({ activity: [STEP] })],
    [
      `POST ${PLAN}/questions/k1/answer`,
      (): Response => json({ ...QUESTION, status: 'answered', answer: 'Owners', itemId: 'q3' }),
    ],
    [`POST ${PLAN}/phase`, (): Response => json({ phase: 'tasks' })],
    [
      `POST ${PLAN}/decisions`,
      (): Response => json({ adr: 'docs/adr/013-row-level-tenancy.md', label: 'ADR-013' }),
    ],
    ['GET /api/folder', (): Response => json({ folder: '/home/me/app' })],
    ['GET /api/files', (): Response => json({ folder: '/home/me/app', files: [] })],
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

function posts(): Call[] {
  return calls.filter((call: Call) => call.method === 'POST');
}

async function showPlan(): Promise<HTMLElement> {
  await usePlanStore.getState().openPlan(SLUG);
  render(
    <TooltipProvider>
      <PlanView />
      <Toaster />
    </TooltipProvider>,
  );
  return screen.findByRole('complementary', { name: 'Agent panel' });
}

describe('the agent panel', () => {
  it('answers a question with a choice or in words, and shows it on the canvas until then', async () => {
    const user = userEvent.setup();
    const panel: HTMLElement = await showPlan();
    expect(await within(panel).findByText('Who invites?')).toBeTruthy();
    expect(document.querySelectorAll('[data-review="asked"]')).toHaveLength(1);
    await user.click(within(panel).getByRole('button', { name: 'Owners' }));
    await waitFor(() => {
      expect(within(panel).queryByText('Who invites?')).toBeNull();
    });
    expect(posts()[0]).toMatchObject({
      url: `${PLAN}/questions/k1/answer`,
      body: { answer: 'Owners' },
    });
    expect(document.querySelectorAll('[data-review="asked"]')).toHaveLength(0);
    act(() => {
      usePlanWorkStore.getState().questionAsked(QUESTION);
    });
    const box: HTMLElement = await within(panel).findByRole('textbox', {
      name: 'Your answer to: Who invites?',
    });
    expect(within(panel).getByRole('button', { name: 'Answer' })).toHaveProperty('disabled', true);
    await user.type(box, 'Admins only{Enter}');
    await waitFor(() => {
      expect(posts()).toHaveLength(2);
    });
    expect(posts()[1]?.body).toEqual({ answer: 'Admins only' });
  });

  it('moves the plan to a phase, writes an ADR, and shows the proposal and activity', async () => {
    const user = userEvent.setup();
    const panel: HTMLElement = await showPlan();
    expect(await within(panel).findByText('Read the sharing code')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Tasks' }));
    await user.click(
      within(panel).getByRole('button', { name: 'Write an ADR for Row-level tenancy' }),
    );
    expect(
      await screen.findByText('Wrote ADR-013 to docs/adr/013-row-level-tenancy.md.'),
    ).toBeTruthy();
    expect(posts().map((call: Call) => call.body)).toEqual([
      { phase: 'tasks' },
      { optionId: 'o1' },
    ]);
    act(() => {
      usePlanAgentStore.getState().proposalArrived(PROPOSAL);
    });
    expect(await within(panel).findByText('1 added · 1 removed')).toBeTruthy();
  });

  it('says why an answer, a phase, an ADR or the questions could not be sent or read', async () => {
    const errors: MockInstance<typeof toast.error> = vi.spyOn(toast, 'error');
    for (const route of ['questions/k1/answer', 'phase', 'decisions']) {
      answers.set(`POST ${PLAN}/${route}`, (): Response => json({ error: 'Nope.' }, 409));
    }
    answers.set(`GET ${PLAN}/activity`, (): Response => json({ error: 'Down.' }, 500));
    const work = usePlanWorkStore.getState();
    await work.loadWork(SLUG);
    await work.answer(QUESTION, 'x');
    await work.setPhase(SLUG, 'tasks');
    await work.recordDecision(SLUG, 'o1');
    [
      "Could not read the agent's questions for this plan. Down.",
      'Could not save your answer. Nope.',
      'Could not move the plan to that phase. Nope.',
      'Could not write the ADR. Nope.',
    ].forEach((message: string, index: number) => {
      expect(errors).toHaveBeenNthCalledWith(index + 1, message, expect.anything());
    });
    expect(usePlanWorkStore.getState().isSending).toBe(false);
  });
});

describe('messaging Claude from the panel', () => {
  it('sends the message and clears the box, or keeps it and says why', async () => {
    const errors: MockInstance<typeof toast.error> = vi.spyOn(toast, 'error');
    const user = userEvent.setup();
    answers.set(`POST ${PLAN}/messages`, (): Response => json({ delivered: 1 }));
    const panel: HTMLElement = await showPlan();
    const box: HTMLElement = within(panel).getByRole('textbox', { name: 'Message to Claude Code' });
    expect(within(panel).getByRole('button', { name: 'Send' })).toHaveProperty('disabled', true);
    await user.type(box, 'Add a risk about invites{Enter}');
    await waitFor(() => {
      expect(box).toHaveProperty('value', '');
    });
    expect(posts().at(-1)).toMatchObject({
      url: `${PLAN}/messages`,
      body: { text: 'Add a risk about invites' },
    });
    answers.set(`POST ${PLAN}/messages`, (): Response =>
      json({ error: 'No Claude Code session is listening.' }, 409),
    );
    await user.type(box, 'Hello{Enter}');
    await waitFor(() => {
      expect(errors).toHaveBeenCalledWith(
        'Could not send your message. No Claude Code session is listening.',
        expect.anything(),
      );
    });
    expect(box).toHaveProperty('value', 'Hello');
  });
});

describe('question and activity events', () => {
  it('keeps questions and lines, and offers to open a plan that is not open', async () => {
    const user = userEvent.setup();
    render(<Toaster />);
    handlePlanEvent({ type: 'question', question: QUESTION });
    handlePlanEvent({ type: 'activity', activity: STEP });
    handlePlanEvent({ type: 'activity', activity: STEP });
    expect(usePlanWorkStore.getState().activity).toEqual([STEP]);
    await user.click(await screen.findByRole('button', { name: 'Answer' }));
    await waitFor(() => {
      expect(usePlanStore.getState().openSlug).toBe(SLUG);
    });
    handlePlanEvent({ type: 'question', question: { ...QUESTION, text: 'Again?' } });
    expect(screen.queryByText(/Again\?/)).toBeNull();
    expect(usePlanWorkStore.getState().questions).toHaveLength(1);
    handlePlanEvent({ type: 'question-answered', question: QUESTION });
    expect(usePlanWorkStore.getState().questions).toEqual([]);
  });
});

describe('decisions on the canvas', () => {
  it('counts a proposal and shows the ADR an option points at', () => {
    expect(proposalCounts(PROPOSAL.operations)).toBe('1 added · 1 removed');
    const option: PlanItem | undefined = makePlan().items.find((item) => item.kind === 'option');
    render(<ItemCard item={{ ...option!, decision: 'ADR-012' }} />);
    expect(screen.getByText('ADR-012')).toBeTruthy();
  });
});
