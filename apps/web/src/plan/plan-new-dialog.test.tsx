import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { makeReadResponse } from './plan-fixtures.ts';
import { PlanList } from './plan-list.tsx';
import { slugFrom } from './plan-new-dialog.tsx';
import { usePlanStore } from './plan-store.ts';

interface Call {
  url: string;
  method: string;
  body: unknown;
}

let calls: Call[];
let created: () => Response;

function json(body: unknown, status: number = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

beforeEach(() => {
  calls = [];
  created = (): Response => json({ slug: 'invite-links' }, 201);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method: string = init.method ?? 'GET';
      calls.push({
        url,
        method,
        body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      });
      if (method === 'POST') {
        return Promise.resolve(created());
      }
      if (url === '/api/plans') {
        return Promise.resolve(json({ folder: '/p', plans: [] }));
      }
      return Promise.resolve(json(makeReadResponse()));
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function openDialog(): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  render(<PlanList folder="/p" />);
  await user.click(screen.getByRole('button', { name: 'New plan' }));
  await screen.findByRole('dialog', { name: 'New plan' });
  return user;
}

describe('the New plan dialog', () => {
  it('makes a folder name from the title', () => {
    expect(slugFrom('  Invite links: v2! ')).toBe('invite-links-v2');
    expect(slugFrom('x'.repeat(70))).toHaveLength(60);
  });

  it('creates the plan from an idea with the chosen agent and phases, and opens it', async () => {
    const user = await openDialog();
    await user.type(screen.getByRole('textbox', { name: 'Title' }), 'Invite links');
    expect(screen.getByRole('textbox', { name: 'Folder name' })).toHaveProperty(
      'value',
      'invite-links',
    );
    await user.click(screen.getByRole('radio', { name: 'Codex' }));
    await user.click(screen.getByRole('checkbox', { name: 'Design' }));
    await user.click(screen.getByRole('button', { name: 'Open plan canvas' }));
    await waitFor(() => {
      expect(usePlanStore.getState().openSlug).toBe('invite-links');
    });
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
      slug: 'invite-links',
      title: 'Invite links',
      source: 'idea',
      agent: 'codex',
      phases: ['brainstorm', 'options', 'tasks', 'handoff'],
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says why a plan cannot be made, and keeps an edited folder name', async () => {
    const user = await openDialog();
    await user.type(screen.getByRole('textbox', { name: 'Folder name' }), 'Bad Name');
    await user.type(screen.getByRole('textbox', { name: 'Title' }), 'Invites');
    await user.type(screen.getByRole('textbox', { name: 'Ticket link' }), 'https://x.test/T-1');
    await user.click(screen.getByRole('button', { name: 'Open plan canvas' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Folder name: Use lowercase letters, digits and dashes, up to 80 characters.',
    );
    created = (): Response => json({ error: 'A plan named invites is already there.' }, 409);
    await user.clear(screen.getByRole('textbox', { name: 'Folder name' }));
    await user.type(screen.getByRole('textbox', { name: 'Folder name' }), 'invites');
    await user.click(screen.getByRole('button', { name: 'Open plan canvas' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('A plan named invites is already there.');
    });
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'New plan' }));
    });
  });
});
