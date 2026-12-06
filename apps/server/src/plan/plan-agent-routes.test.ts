import {
  diagramCheckResponseSchema,
  openPlanResponseSchema,
  planEventSchema,
  trustStateSchema,
} from '@nautink/contracts/plan-events';
import { proposalListResponseSchema, proposalSchema } from '@nautink/contracts/plan-proposal';
import { createSseStreamDecoder } from '@nautink/contracts/sse';
import { appendFile, cp, mkdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { TextDecoder } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PlanHub } from './plan-hub.ts';
import {
  APP_PAGE,
  makeTempDir,
  postJson,
  readError,
  startTestServer,
} from '../../tests/test-server.ts';

import type { TestServer } from '../../tests/test-server.ts';
import type { PlanEvent } from '@nautink/contracts/plan-events';
import type { Proposal } from '@nautink/contracts/plan-proposal';
import type { SseStreamDecoder } from '@nautink/contracts/sse';

const FIXTURE: string = path.join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  '..',
  'packages',
  'plan-core',
  'fixtures',
  'team-workspaces',
);

const TOKEN: string = 'test-token';
const SLUG: string = 'team-workspaces';

let home: string;
let project: string;
let planDir: string;
let hub: PlanHub;
let server: TestServer;

beforeEach(async () => {
  home = await makeTempDir('agent-home');
  project = path.join(home, 'dev', 'app');
  planDir = path.join(project, 'docs', 'plan', SLUG);
  await mkdir(path.join(project, '.git'), { recursive: true });
  await cp(FIXTURE, planDir, { recursive: true });
  hub = new PlanHub(home, TOKEN);
  server = await startTestServer({ homeDir: home, planHub: hub });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await server.close();
});

interface Call {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
}

function agentHeaders(cwd: string = project): Record<string, string> {
  return { Authorization: `Bearer ${TOKEN}`, 'x-nautink-cwd': cwd, 'x-nautink-agent': 'Claude' };
}

async function call(
  route: string,
  headers: Record<string, string>,
  init: Call = {},
): Promise<Response> {
  return fetch(`${server.url}${route}`, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: { 'Content-Type': 'application/json', ...headers, ...init.headers },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
}

async function asAgent(route: string, init: Call = {}): Promise<Response> {
  return call(route, agentHeaders(), init);
}

async function asApp(route: string, init: Call = {}): Promise<Response> {
  return call(route, APP_PAGE, init);
}

function trustProject(): void {
  hub.trust.decide(project, true);
}

/** Reads plan events from the app's stream until `count` have come. */
async function listen(): Promise<{
  next: (count: number) => Promise<PlanEvent[]>;
  stop: () => void;
}> {
  const controller: AbortController = new AbortController();
  const response: Response = await fetch(`${server.url}/api/plans/events`, {
    headers: APP_PAGE,
    signal: controller.signal,
  });
  expect(response.headers.get('content-type')).toBe('text/event-stream');
  const reader = (response.body as ReadableStream<Uint8Array>).getReader();
  const decoder: SseStreamDecoder<PlanEvent> = createSseStreamDecoder(planEventSchema);
  const text: TextDecoder = new TextDecoder();
  const seen: PlanEvent[] = [];
  return {
    next: async (count: number): Promise<PlanEvent[]> => {
      while (seen.length < count) {
        const chunk = await reader.read();
        seen.push(...decoder.push(text.decode(chunk.value)));
      }
      return seen.splice(0, count);
    },
    stop: (): void => {
      controller.abort();
    },
  };
}

const NOTE: Record<string, unknown> = {
  op: 'add',
  item: { kind: 'note', tag: 'risk', text: 'Teams may outgrow one workspace', source: null },
};
const REMOVE_DIAGRAM: Record<string, unknown> = { op: 'remove', id: 'd1' };

async function propose(operations: unknown[], wait: string = '0'): Promise<Proposal> {
  const response: Response = await asAgent(`/api/plans/${SLUG}/proposals?wait=${wait}`, {
    body: { agent: 'claude', summary: 'Add a risk', operations },
  });
  expect(response.status).toBe(200);
  return proposalSchema.parse(await response.json());
}

async function decide(id: string, accept: number[]): Promise<Response> {
  return asApp(`/api/plans/${SLUG}/proposals/${id}/decision`, { body: { accept } });
}

describe('who may call the plan routes', () => {
  it('lets in the MCP server with the token and the app page, and no one else', async () => {
    trustProject();
    expect((await asAgent('/api/plans')).status).toBe(200);
    expect((await call('/api/plans', { Authorization: 'Bearer nope' })).status).toBe(403);
    const local: Response = await call('/api/plans', { Origin: 'http://localhost:5173' });
    expect(await local.json()).toMatchObject({ folder: project });
    const other: Response = await call('/api/plans', { Origin: 'not a url' });
    expect(await readError(other)).toBe(
      'Only the Nautink app and its MCP server may use the plan routes.',
    );
  });

  it('keeps trust and proposal decisions for the user', async () => {
    trustProject();
    const trust: Response = await asAgent('/api/plans/trust');
    expect(trust.status).toBe(403);
    expect(await readError(trust)).toBe(
      'Only the user can do this, in the Nautink app: GET /api/plans/trust',
    );
    expect((await asAgent(`/api/plans/${SLUG}/proposals/x/decision`, { body: {} })).status).toBe(
      403,
    );
  });
});

describe('repo trust', () => {
  it('asks the user once for a new repo, then lets the agent in and opens its repo', async () => {
    const events = await listen();
    const first: Response = await asAgent('/api/plans');
    expect(first.status).toBe(403);
    expect(await first.json()).toMatchObject({ code: 'not_allowed' });
    await asAgent('/api/plans');
    const [asked] = await events.next(1);
    expect(asked).toMatchObject({
      type: 'trust-request',
      request: { repo: project, agent: 'Claude' },
    });
    const state = trustStateSchema.parse(await (await asApp('/api/plans/trust')).json());
    expect(state.pending.map((request) => request.repo)).toEqual([project]);
    const allowed: Response = await asApp('/api/plans/trust', {
      body: { repo: project, isAllowed: true },
    });
    expect(trustStateSchema.parse(await allowed.json())).toEqual({
      trusted: [project],
      pending: [],
    });
    expect((await events.next(1))[0]).toEqual({
      type: 'trust-decided',
      repo: project,
      isAllowed: true,
    });
    events.stop();
    expect(await (await asApp('/api/plans')).json()).toMatchObject({ folder: project });
    expect(new PlanHub(home).trust.isTrusted(project)).toBe(true);
  });

  it('refuses a repo, and checks the decision body and the repo', async () => {
    const refused: Response = await asApp('/api/plans/trust', {
      body: { repo: '/no/such', isAllowed: false },
    });
    expect(await refused.json()).toEqual({ trusted: [], pending: [] });
    expect((await asApp('/api/plans/trust', { body: { repo: '' } })).status).toBe(400);
    const missing: Response = await asApp('/api/plans/trust', {
      body: { repo: path.join(home, 'nope'), isAllowed: true },
    });
    expect(missing.status).toBe(400);
  });

  it('finds the git root of the agent folder, and refuses a folder outside any repo', async () => {
    trustProject();
    await asApp('/api/folder', { body: { path: home } });
    const nested: Response = await call('/api/plans', agentHeaders(path.join(planDir)));
    expect(await nested.json()).toMatchObject({ folder: project });
    const loose: string = path.join(home, 'loose');
    await mkdir(loose);
    const outside: Response = await call('/api/plans', agentHeaders(loose));
    expect(outside.status).toBe(400);
    expect(await readError(outside)).toBe(
      `${loose} is not inside a git repository, so there is no repo to plan in.`,
    );
    const noCwd: Response = await call('/api/plans', { Authorization: `Bearer ${TOKEN}` });
    expect(await readError(noCwd)).toBe('The MCP server sent no working folder (got "").');
  });

  it('answers 500 when checking the repo fails for another reason', async () => {
    vi.spyOn(hub.trust, 'isTrusted').mockImplementation(() => {
      throw new Error('boom');
    });
    expect((await asAgent('/api/plans')).status).toBe(500);
  });

  it('names an agent that sends no name', async () => {
    await call('/api/plans', { Authorization: `Bearer ${TOKEN}`, 'x-nautink-cwd': project });
    expect(hub.trust.state().pending[0]?.agent).toBe('An agent');
  });
});

describe('POST /api/plans and /open', () => {
  it('starts a plan folder once', async () => {
    trustProject();
    const request = {
      slug: 'new-plan',
      title: 'New plan',
      source: 'idea',
      phases: ['brainstorm', 'tasks'],
      agent: 'claude',
    };
    const created: Response = await asAgent('/api/plans', { body: request });
    expect(created.status).toBe(201);
    expect(await created.json()).toEqual({ slug: 'new-plan' });
    const text: string = await readFile(path.join(project, 'docs/plan/new-plan/plan.md'), 'utf8');
    expect(text).toContain('phase: brainstorm');
    expect(text).toContain('# New plan');
    expect((await asAgent('/api/plans', { body: request })).status).toBe(409);
    expect((await asAgent('/api/plans', { body: { ...request, title: 'a\nb' } })).status).toBe(400);
  });

  it('opens a plan in every app tab', async () => {
    trustProject();
    const events = await listen();
    const opened: Response = await asAgent(`/api/plans/${SLUG}/open`, { method: 'POST' });
    expect(openPlanResponseSchema.parse(await opened.json())).toEqual({
      url: `${server.url}/`,
      viewers: 1,
    });
    expect(await events.next(1)).toEqual([{ type: 'open-plan', slug: SLUG }]);
    events.stop();
    expect((await asAgent('/api/plans/nope/open', { method: 'POST' })).status).toBe(404);
  });
});

describe('proposals', () => {
  beforeEach(() => {
    trustProject();
  });

  it('keeps a proposal pending for the user and lists it', async () => {
    const proposal: Proposal = await propose([NOTE]);
    expect(proposal).toMatchObject({ status: 'pending', agent: 'claude', slug: SLUG });
    expect(proposal.operations[0]).toMatchObject({ op: 'add', item: { kind: 'note', id: 'n3' } });
    const listed = proposalListResponseSchema.parse(
      await (await asApp(`/api/plans/${SLUG}/proposals`)).json(),
    );
    expect(listed.proposals.map((entry) => entry.id)).toEqual([proposal.id]);
    const again: Response = await asAgent(`/api/plans/${SLUG}/proposals/${proposal.id}?wait=0`);
    expect(await again.json()).toMatchObject({ id: proposal.id, status: 'pending' });
    expect((await asAgent(`/api/plans/${SLUG}/proposals/nope`)).status).toBe(404);
  });

  it('answers the waiting agent once the user accepts, and writes the files', async () => {
    const events = await listen();
    const waiting: Promise<Response> = asAgent(`/api/plans/${SLUG}/proposals?wait=30`, {
      body: { agent: 'claude', summary: 'Two changes', operations: [NOTE, REMOVE_DIAGRAM] },
    });
    const [shown] = await events.next(1);
    if (shown?.type !== 'proposal') {
      throw new Error('Expected a proposal event.');
    }
    const decided: Response = await decide(shown.proposal.id, [0, 1]);
    expect(await decided.json()).toMatchObject({ status: 'accepted', acceptedIds: ['n3', 'd1'] });
    expect(await (await waiting).json()).toMatchObject({ status: 'accepted' });
    const after: PlanEvent[] = await events.next(3);
    expect(after.map((event: PlanEvent) => event.type)).toEqual([
      'activity',
      'activity',
      'proposal-decided',
    ]);
    events.stop();
    expect(await readFile(path.join(planDir, 'brainstorm.md'), 'utf8')).toContain(
      'Teams may outgrow one workspace',
    );
    await expect(stat(path.join(planDir, 'architecture.mmd'))).rejects.toThrow(/ENOENT/);
    expect((await decide(shown.proposal.id, [])).status).toBe(409);
  });

  it('accepts part of a proposal, or none of it', async () => {
    const some: Proposal = await propose([NOTE, REMOVE_DIAGRAM]);
    expect(await (await decide(some.id, [1])).json()).toMatchObject({
      status: 'partly',
      acceptedIds: ['d1'],
    });
    const none: Proposal = await propose([NOTE]);
    const before: string = await readFile(path.join(planDir, 'brainstorm.md'), 'utf8');
    expect(await (await decide(none.id, [])).json()).toMatchObject({ status: 'rejected' });
    expect(await readFile(path.join(planDir, 'brainstorm.md'), 'utf8')).toBe(before);
  });

  it('refuses bad proposals and bad decisions', async () => {
    const fromApp: Response = await asApp(`/api/plans/${SLUG}/proposals`, { body: {} });
    expect(await readError(fromApp)).toBe(
      'Only an agent proposes; edit the plan in the app instead.',
    );
    expect((await asAgent(`/api/plans/${SLUG}/proposals`, { body: {} })).status).toBe(400);
    const body = { agent: 'claude', summary: 's', operations: [NOTE] };
    for (const wait of ['abc', '', '-1', '1&wait=2']) {
      const bad: Response = await asAgent(`/api/plans/${SLUG}/proposals?wait=${wait}`, { body });
      expect(bad.status).toBe(400);
    }
    const unknown: Response = await asAgent(`/api/plans/${SLUG}/proposals`, {
      body: { ...body, operations: [{ op: 'remove', id: 'zz' }] },
    });
    expect(await readError(unknown)).toMatch(/^Operation 1: /);
    const proposal: Proposal = await propose([NOTE]);
    expect((await decide(proposal.id, [3])).status).toBe(400);
    expect(
      (await asApp(`/api/plans/${SLUG}/proposals/${proposal.id}/decision`, { body: {} })).status,
    ).toBe(400);
    expect((await decide('nope', [0])).status).toBe(404);
  });

  it('will not write a plan whose files have errors', async () => {
    const proposal: Proposal = await propose([NOTE]);
    await appendFile(
      path.join(planDir, 'tasks.md'),
      '\n## T1 · Again <!-- nautink:item t9 -->\n- Depends on: none\n- Assignee: Codex\n- Touches: x\n- Acceptance: y\n',
    );
    const refused: Response = await decide(proposal.id, [0]);
    expect(refused.status).toBe(409);
    expect(await readError(refused)).toMatch(
      /^Fix the errors in the plan's files first\. tasks\.md:\d+: /,
    );
  });
});

describe('POST /api/diagrams/check', () => {
  beforeEach(() => {
    trustProject();
  });

  it('checks Mermaid code', async () => {
    const check = async (code: unknown): Promise<Response> =>
      asAgent('/api/diagrams/check', { body: { code } });
    expect(
      diagramCheckResponseSchema.parse(await (await check('flowchart LR\n  a --> b')).json()),
    ).toEqual({ isValid: true, error: null, line: null });
    const broken = diagramCheckResponseSchema.parse(
      await (await check('flowchart LR\n  a --> b\n  c[[[')).json(),
    );
    expect(broken).toMatchObject({ isValid: false, line: 3 });
    const unknown = diagramCheckResponseSchema.parse(await (await check('nonsense')).json());
    expect(unknown).toMatchObject({ isValid: false, line: null });
    expect((await check(3)).status).toBe(400);
  });
});

describe('postJson', () => {
  it('sends extra headers', async () => {
    const response: Response = await postJson(`${server.url}/api/plans/trust`, {}, APP_PAGE);
    expect(response.status).toBe(400);
  });
});
