import { Toaster } from '@nautink/ui/components/sonner';
import { TooltipProvider } from '@nautink/ui/components/tooltip';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { handlePlanEvent } from './plan-agent-runtime.ts';
import { makeReadResponse } from './plan-fixtures.ts';
import { usePlanStore } from './plan-store.ts';
import { PlanView } from './plan-view.tsx';

import type { HandoffPreview, HandoffResult } from '@nautink/contracts/plan-handoff';
import type { MockInstance } from 'vitest';

const SLUG: string = 'team-workspaces';
const PLAN: string = `/api/plans/${SLUG}`;

const TASK = {
  key: 'T1',
  title: 'Add team_id',
  assignee: 'Codex',
  dependsOn: [],
  prompt: '# T1 · Add team_id',
};

const PREVIEW: HandoffPreview = {
  tasks: [
    TASK,
    { ...TASK, key: 'T2', title: 'Workspace service', assignee: null, dependsOn: ['T1'] },
  ],
  gaps: ['Open question: Who can invite?'],
  files: [
    { path: `docs/plan/${SLUG}/plan.md`, action: 'change', destination: null },
    { path: `docs/plan/${SLUG}/tasks.md`, action: 'saved', destination: null },
    { path: `docs/plans/${SLUG}.md`, action: 'create', destination: 'plan-file' },
  ],
};

const RESULT: HandoffResult = {
  destination: 'github',
  files: [`docs/plan/${SLUG}/plan.md`],
  issues: [{ key: 'T1', url: 'https://github.com/acme/app/issues/12' }],
  tasks: [TASK],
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
    [`GET ${PLAN}/questions`, (): Response => json({ questions: [] })],
    [`GET ${PLAN}/activity`, (): Response => json({ activity: [] })],
    [`GET ${PLAN}/handoff`, (): Response => json(PREVIEW)],
    [`POST ${PLAN}/handoff`, (): Response => json(RESULT)],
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

async function openHandoff(): Promise<HTMLElement> {
  const user = userEvent.setup();
  await usePlanStore.getState().openPlan(SLUG);
  render(
    <TooltipProvider>
      <PlanView />
      <Toaster />
    </TooltipProvider>,
  );
  await user.click(screen.getByRole('button', { name: 'Hand off' }));
  return screen.findByRole('complementary', { name: 'Hand off' });
}

describe('the handoff screen', () => {
  it('lists files, tasks and gaps, and hands off once the user confirms', async () => {
    const user = userEvent.setup();
    const panel: HTMLElement = await openHandoff();
    expect(screen.getByRole('article', { name: 'Plan document' }).textContent).toContain(
      'Let teams share diagrams.',
    );
    expect(await within(panel).findByText(`docs/plan/${SLUG}/plan.md`)).toBeTruthy();
    expect(within(panel).queryByText(`docs/plans/${SLUG}.md`)).toBeNull();
    expect(within(panel).getByText('Workspace service')).toBeTruthy();
    expect(within(panel).getByText('anyone')).toBeTruthy();
    expect(within(panel).getByText('Open question: Who can invite?')).toBeTruthy();
    await user.click(within(panel).getByRole('radio', { name: 'Plan file' }));
    expect(within(panel).getByText(`docs/plans/${SLUG}.md`)).toBeTruthy();
    await user.click(within(panel).getByRole('radio', { name: 'GitHub issues' }));
    const handOff: HTMLElement = within(panel).getByRole('button', { name: 'Hand off' });
    expect(handOff).toHaveProperty('disabled', true);
    await user.click(within(panel).getByRole('checkbox', { name: 'Hand off anyway' }));
    await user.click(handOff);
    expect(await within(panel).findByText('Handed off.')).toBeTruthy();
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
      destination: 'github',
      isConfirmed: true,
    });
    expect(
      within(panel).getByRole('link', { name: 'https://github.com/acme/app/issues/12' }),
    ).toBeTruthy();
  });

  it('copies a task prompt, and goes back to the canvas', async () => {
    const user = userEvent.setup();
    answers.set(`GET ${PLAN}/handoff`, (): Response => json({ ...PREVIEW, gaps: [] }));
    const panel: HTMLElement = await openHandoff();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    await user.click(await within(panel).findByRole('button', { name: 'Hand off' }));
    await user.click(await within(panel).findByRole('button', { name: 'Copy prompt' }));
    expect(writeText).toHaveBeenCalledWith('# T1 · Add team_id');
    expect(await screen.findByText('Copied the prompt for T1.')).toBeTruthy();
    writeText.mockRejectedValueOnce(new Error('Denied.'));
    const errors: MockInstance<typeof toast.error> = vi.spyOn(toast, 'error');
    await user.click(within(panel).getByRole('button', { name: 'Copy prompt' }));
    await waitFor(() => {
      expect(errors).toHaveBeenCalledWith('Could not copy the prompt. Denied.', expect.anything());
    });
    await user.click(screen.getByRole('button', { name: 'Back to canvas' }));
    expect(screen.queryByRole('complementary', { name: 'Hand off' })).toBeNull();
  });

  it('says why the handoff failed', async () => {
    const user = userEvent.setup();
    const errors: MockInstance<typeof toast.error> = vi.spyOn(toast, 'error');
    answers.set(`GET ${PLAN}/handoff`, (): Response => json({ ...PREVIEW, gaps: [] }));
    answers.set(`POST ${PLAN}/handoff`, (): Response => json({ error: 'gh failed.' }, 502));
    const panel: HTMLElement = await openHandoff();
    await user.click(await within(panel).findByRole('button', { name: 'Hand off' }));
    await waitFor(() => {
      expect(errors).toHaveBeenCalledWith(
        'Could not hand the plan off. gh failed.',
        expect.anything(),
      );
    });
  });

  it('says why the handoff cannot be prepared', async () => {
    answers.set(`GET ${PLAN}/handoff`, (): Response => json({ error: 'Plan has errors.' }, 409));
    const panel: HTMLElement = await openHandoff();
    expect((await within(panel).findByRole('alert')).textContent).toBe(
      'Could not prepare the handoff. Plan has errors.',
    );
  });

  it('opens the handoff screen when an agent asks for it', async () => {
    render(<Toaster />);
    handlePlanEvent({ type: 'handoff-requested', slug: SLUG, agent: 'claude-code' });
    expect(
      await screen.findByText(`claude-code asks you to hand off the plan ${SLUG}.`),
    ).toBeTruthy();
    await waitFor(() => {
      expect(usePlanStore.getState()).toMatchObject({ openSlug: SLUG, view: 'handoff' });
    });
    handlePlanEvent({ type: 'handoff-requested', slug: SLUG, agent: 'claude-code' });
    expect(usePlanStore.getState().view).toBe('handoff');
  });
});
