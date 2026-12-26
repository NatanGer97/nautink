import {
  activityListResponseSchema,
  agentQuestionSchema,
  planActivitySchema,
  questionListResponseSchema,
  recordDecisionResponseSchema,
} from '@nautink/contracts/plan-agent';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { PlanHub } from './plan-hub.ts';
import { writeNewProjectFile } from './plan-writes.ts';
import { APP_PAGE, makeTempDir, readError, startTestServer } from '../../tests/test-server.ts';

import type { TestServer } from '../../tests/test-server.ts';
import type { AgentQuestion, PlanActivity } from '@nautink/contracts/plan-agent';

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
const PLAN: string = `/api/plans/${SLUG}`;

let home: string;
let project: string;
let planDir: string;
let hub: PlanHub;
let server: TestServer;

beforeEach(async () => {
  home = await makeTempDir('work-home');
  project = path.join(home, 'dev', 'app');
  planDir = path.join(project, 'docs', 'plan', SLUG);
  await mkdir(path.join(project, '.git'), { recursive: true });
  await cp(FIXTURE, planDir, { recursive: true });
  hub = new PlanHub(home, TOKEN);
  hub.trust.decide(project, true);
  server = await startTestServer({ homeDir: home, planHub: hub });
  // An agent call in a trusted repo makes it the project folder, as the app's calls need.
  expect((await asAgent(PLAN)).status).toBe(200);
});

afterEach(async () => {
  await server.close();
});

async function call(
  route: string,
  headers: Record<string, string>,
  body?: unknown,
): Promise<Response> {
  return fetch(`${server.url}${route}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function asAgent(route: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${TOKEN}`,
    'x-nautink-cwd': project,
    'x-nautink-agent': 'Claude',
  };
  return call(route, headers, body);
}

async function asApp(route: string, body?: unknown): Promise<Response> {
  return call(route, APP_PAGE, body);
}

async function planFile(name: string): Promise<string> {
  return readFile(path.join(planDir, name), 'utf8');
}

async function activity(): Promise<PlanActivity[]> {
  const body: unknown = await (await asApp(`${PLAN}/activity`)).json();
  return activityListResponseSchema.parse(body).activity;
}

describe('phases and steps', () => {
  it('moves the plan to a phase, by the agent or the user, and logs who did it', async () => {
    const moved: Response = await asAgent(`${PLAN}/phase`, { phase: 'tasks' });
    expect(await moved.json()).toEqual({ phase: 'tasks' });
    expect(await planFile('plan.md')).toContain('phase: tasks');
    expect((await asApp(`${PLAN}/phase`, { phase: 'options' })).status).toBe(200);
    expect((await activity()).map((line: PlanActivity) => [line.actor, line.text])).toEqual([
      ['Claude', 'Moved to tasks'],
      ['You', 'Moved to options'],
    ]);
  });

  it('refuses a phase the plan does not have, and a bad body', async () => {
    await writeFile(
      path.join(planDir, 'plan.md'),
      (await planFile('plan.md')).replace(
        'phases: [brainstorm, options, design, tasks, handoff]',
        'phases: [design, tasks]',
      ),
    );
    const refused: Response = await asAgent(`${PLAN}/phase`, { phase: 'handoff' });
    expect(refused.status).toBe(400);
    expect(await readError(refused)).toBe(
      '"handoff" is not one of this plan\'s phases: design, tasks.',
    );
    expect((await asAgent(`${PLAN}/phase`, { phase: 'later' })).status).toBe(400);
  });

  it('logs a step the agent reports, for a plan that exists', async () => {
    const reported: Response = await asAgent(`${PLAN}/steps`, {
      agent: 'claude',
      text: 'Read the sharing code',
    });
    expect(reported.status).toBe(201);
    expect(planActivitySchema.parse(await reported.json())).toMatchObject({
      kind: 'step',
      actor: 'claude',
    });
    expect((await activity()).map((line: PlanActivity) => line.text)).toEqual([
      'Read the sharing code',
    ]);
    expect((await asAgent(`${PLAN}/steps`, { agent: 'claude', text: 'a\nb' })).status).toBe(400);
    expect((await asAgent('/api/plans/nope/steps', { agent: 'c', text: 'x' })).status).toBe(404);
    expect((await asApp('/api/plans/nope/activity')).status).toBe(404);
  });
});

describe('questions', () => {
  const ASK = { agent: 'claude', text: 'Bill per seat?', choices: ['yes', 'no'] };

  it('keeps a question pending until the user answers, then writes it to the plan', async () => {
    const asked: AgentQuestion = agentQuestionSchema.parse(
      await (await asAgent(`${PLAN}/questions?wait=0`, ASK)).json(),
    );
    expect(asked).toMatchObject({ status: 'pending', answer: null, itemId: null });
    const listed = questionListResponseSchema.parse(
      await (await asApp(`${PLAN}/questions`)).json(),
    );
    expect(listed.questions.map((question: AgentQuestion) => question.id)).toEqual([asked.id]);
    const waiting: Promise<Response> = asAgent(`${PLAN}/questions/${asked.id}?wait=30`);
    const answered: Response = await asApp(`${PLAN}/questions/${asked.id}/answer`, {
      answer: 'yes',
    });
    expect(await answered.json()).toMatchObject({
      status: 'answered',
      answer: 'yes',
      itemId: 'q3',
    });
    expect(await (await waiting).json()).toMatchObject({ status: 'answered', answer: 'yes' });
    expect(await planFile('brainstorm.md')).toContain(
      '- [x] Bill per seat? Choices: yes, no Answer: yes <!-- nautink:item q3 -->',
    );
    expect((await activity()).map((line: PlanActivity) => line.kind)).toEqual([
      'question',
      'answer',
    ]);
  });

  it('answers each question once, only from the app, and 404s an unknown one', async () => {
    const asked: AgentQuestion = agentQuestionSchema.parse(
      await (await asAgent(`${PLAN}/questions`, ASK)).json(),
    );
    const route: string = `${PLAN}/questions/${asked.id}/answer`;
    expect((await asAgent(route, { answer: 'no' })).status).toBe(403);
    expect((await asApp(route, { answer: ' ' })).status).toBe(400);
    expect((await asApp(route, { answer: 'no' })).status).toBe(200);
    const again: Response = await asApp(route, { answer: 'no' });
    expect(again.status).toBe(409);
    expect(await readError(again)).toBe('This question is already answered.');
    expect((await asApp(`${PLAN}/questions/nope/answer`, { answer: 'x' })).status).toBe(404);
    expect((await asAgent(`${PLAN}/questions/nope`)).status).toBe(404);
    expect((await asAgent(`${PLAN}/questions?wait=x`, ASK)).status).toBe(400);
    expect((await asAgent(`${PLAN}/questions`, { ...ASK, choices: 'yes' })).status).toBe(400);
    expect((await asAgent('/api/plans/nope/questions', ASK)).status).toBe(404);
  });
});

describe('decisions as ADRs', () => {
  async function record(optionId: string): Promise<Response> {
    return asApp(`${PLAN}/decisions`, { optionId });
  }

  it('writes the ADR next to the plan when the repo has no ADR folder', async () => {
    const recorded: Response = await record('o2');
    expect(recordDecisionResponseSchema.parse(await recorded.json())).toEqual({
      adr: `docs/plan/${SLUG}/decisions/001-b-schema-per-team.md`,
      label: 'ADR-001',
    });
    const text: string = await planFile('decisions/001-b-schema-per-team.md');
    expect(text).toContain('# ADR-001: B · Schema per team');
    expect(text).toContain('From the plan [Team workspaces](../plan.md)');
    expect(await planFile('options.md')).toContain('Status: chosen, see ADR-001');
    expect((await activity()).map((line: PlanActivity) => line.kind)).toEqual(['adr']);
  });

  it("uses the repo's ADR folder and template, numbered after its ADRs", async () => {
    const adrDir: string = path.join(project, 'docs', 'adr');
    await mkdir(adrDir, { recursive: true });
    await writeFile(path.join(adrDir, '000-template.md'), '# ADR-XXX: T\n## Decision\nx\n');
    await writeFile(path.join(adrDir, '007-old.md'), '# ADR-007\n');
    const recorded = recordDecisionResponseSchema.parse(await (await record('o2')).json());
    expect(recorded).toEqual({ adr: 'docs/adr/008-b-schema-per-team.md', label: 'ADR-008' });
    expect(await readFile(path.join(project, recorded.adr), 'utf8')).toBe(
      '# ADR-008: B · Schema per team <!-- nautink:item dec-o2 -->\n## Decision\nChosen: B · Schema per team.\n',
    );
    expect(await readdir(adrDir)).toHaveLength(3);
  });

  it('refuses an option already decided, a non-option, and an ADR file in the way', async () => {
    const decided: Response = await record('o1');
    expect(decided.status).toBe(400);
    expect(await readError(decided)).toBe('A · Row-level tenancy is already recorded in ADR-012.');
    expect((await record('t1')).status).toBe(400);
    expect((await asAgent(`${PLAN}/decisions`, { optionId: 'o2' })).status).toBe(403);
    expect((await record('')).status).toBe(400);
    await expect(writeNewProjectFile(project, `docs/plan/${SLUG}/options.md`, 'x')).rejects.toThrow(
      `docs/plan/${SLUG}/options.md is already there.`,
    );
  });
});
