import {
  handoffAskSchema,
  handoffPreviewSchema,
  handoffResultSchema,
} from '@nautink/contracts/plan-handoff';
import { chmod, cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PlanHub } from './plan-hub.ts';
import { APP_PAGE, makeTempDir, readError, startTestServer } from '../../tests/test-server.ts';

import type { TestServer } from '../../tests/test-server.ts';
import type { HandoffAsk, HandoffPreview, HandoffResult } from '@nautink/contracts/plan-handoff';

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

/**
 * A stand-in for `gh`: prints the repo URL for `repo view`, else the next issue URL; logs its
 * arguments and fails on issue `FAIL_AT`.
 */
const FAKE_GH: string = `#!/bin/sh
dir=$(dirname "$0")
printf '%s\\n---\\n' "$*" >> "$dir/args"
if [ "$1" = "repo" ]; then echo "https://github.com/acme/app"; exit 0; fi
n=$(cat "$dir/count" 2>/dev/null || echo 11)
n=$((n+1))
echo $n > "$dir/count"
if [ "$n" = "$FAIL_AT" ]; then echo "HTTP 401: Bad credentials" >&2; exit 1; fi
echo "Creating issue in acme/app"
echo "https://github.com/acme/app/issues/$n"
`;

let home: string;
let project: string;
let planDir: string;
let ghDir: string;
let hub: PlanHub;
let server: TestServer;

beforeEach(async () => {
  home = await makeTempDir('handoff-home');
  project = path.join(home, 'dev', 'app');
  planDir = path.join(project, 'docs', 'plan', SLUG);
  ghDir = path.join(home, 'gh');
  await mkdir(path.join(project, '.git'), { recursive: true });
  await mkdir(ghDir);
  await cp(FIXTURE, planDir, { recursive: true });
  await writeFile(path.join(ghDir, 'gh'), FAKE_GH);
  await chmod(path.join(ghDir, 'gh'), 0o755);
  vi.stubEnv('GH_BIN', path.join(ghDir, 'gh'));
  hub = new PlanHub(home, TOKEN);
  hub.trust.decide(project, true);
  server = await startTestServer({ homeDir: home, planHub: hub });
  expect((await asAgent(PLAN)).status).toBe(200);
});

afterEach(async () => {
  vi.unstubAllEnvs();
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

async function handOff(destination: string): Promise<Response> {
  return asApp(`${PLAN}/handoff`, { destination, isConfirmed: true });
}

async function answerOpenQuestion(): Promise<void> {
  const brainstorm: string = path.join(planDir, 'brainstorm.md');
  const text: string = await readFile(brainstorm, 'utf8');
  await writeFile(
    brainstorm,
    text.replace(
      '- [ ] Invite teammates by email or by link? Choices: email, link, both',
      '- [x] Invite teammates by email or by link? Answer: link',
    ),
  );
}

describe('handoff preview', () => {
  it('lists the tasks in order with prompts, what is missing, and the files', async () => {
    const preview: HandoffPreview = handoffPreviewSchema.parse(
      await (await asApp(`${PLAN}/handoff`)).json(),
    );
    expect(preview.tasks.map((task) => task.key)).toEqual(['T1', 'T2']);
    expect(preview.tasks[1]?.prompt).toContain('# T2 · Workspace service');
    expect(preview.gaps).toEqual(['Open question: Invite teammates by email or by link?']);
    expect(preview.files).toContainEqual({
      path: `docs/plan/${SLUG}/plan.md`,
      action: 'change',
      destination: null,
    });
    expect(preview.files).toContainEqual({
      path: `docs/plan/${SLUG}/tasks.md`,
      action: 'saved',
      destination: null,
    });
    expect(preview.files.at(-1)).toEqual({
      path: `docs/plans/${SLUG}.md`,
      action: 'create',
      destination: 'plan-file',
    });
  });
});

describe('handing off', () => {
  it('asks to confirm what is missing, then marks the plan handed off with prompts', async () => {
    const refused: Response = await asApp(`${PLAN}/handoff`, { destination: 'agent' });
    expect(refused.status).toBe(409);
    expect(await readError(refused)).toBe(
      'Confirm the handoff first. Missing: Open question: Invite teammates by email or by link?',
    );
    const result: HandoffResult = handoffResultSchema.parse(await (await handOff('agent')).json());
    expect(result).toMatchObject({
      destination: 'agent',
      files: [`docs/plan/${SLUG}/plan.md`],
      issues: [],
    });
    expect(result.tasks.map((task) => task.key)).toEqual(['T1', 'T2']);
    expect(await readFile(path.join(planDir, 'plan.md'), 'utf8')).toContain('status: handed-off');
    expect(hub.activity.list(SLUG).at(-1)?.text).toBe('Handed off: prompts for a coding agent');
    expect(
      (await asAgent(`${PLAN}/handoff`, { destination: 'agent', isConfirmed: true })).status,
    ).toBe(403);
    expect((await asApp(`${PLAN}/handoff`, { destination: 'jira' })).status).toBe(400);
  });

  it("writes the plan file, in the repo's template when it has one", async () => {
    await answerOpenQuestion();
    const result: HandoffResult = handoffResultSchema.parse(
      await (await asApp(`${PLAN}/handoff`, { destination: 'plan-file' })).json(),
    );
    expect(result.files).toEqual([`docs/plan/${SLUG}/plan.md`, `docs/plans/${SLUG}.md`]);
    const written: string = await readFile(
      path.join(project, 'docs', 'plans', `${SLUG}.md`),
      'utf8',
    );
    expect(written).toContain('- [ ] **T1 — Add team_id to diagrams**');
    expect(written).toContain('See [ADR-012](../adr/012-row-level-tenancy.md).');
    const preview: HandoffPreview = handoffPreviewSchema.parse(
      await (await asApp(`${PLAN}/handoff`)).json(),
    );
    expect(preview.files.at(-1)?.action).toBe('replace');
    await writeFile(path.join(project, 'docs', 'plans', '.nautink-template.md'), '# {{title}}\n');
    await handOff('plan-file');
    expect(await readFile(path.join(project, 'docs', 'plans', `${SLUG}.md`), 'utf8')).toBe(
      '# Team workspaces\n',
    );
    await writeFile(path.join(project, 'docs', 'plans', '.nautink-template.md'), '{{owner}}');
    expect((await handOff('plan-file')).status).toBe(400);
  });

  it('makes one GitHub issue per task with gh, linking the issues they depend on', async () => {
    const planFile: string = path.join(planDir, 'plan.md');
    const text: string = await readFile(planFile, 'utf8');
    await writeFile(planFile, text.replace('copies rows.', 'copies rows ([map](map.mmd)).'));
    const result: HandoffResult = handoffResultSchema.parse(await (await handOff('github')).json());
    expect(result.issues).toEqual([
      { key: 'T1', url: 'https://github.com/acme/app/issues/12' },
      { key: 'T2', url: 'https://github.com/acme/app/issues/13' },
    ]);
    const args: string = await readFile(path.join(ghDir, 'args'), 'utf8');
    expect(args).toContain('issue create --title T1 · Add team_id to diagrams --body Task T1');
    expect(args).toContain('## Depends on\n- [ ] #12 T1');
    expect(args).toContain('repo view --json url --jq .url');
    expect(args).toContain(
      `copies rows ([map](https://github.com/acme/app/blob/HEAD/docs/plan/${SLUG}/map.mmd)).`,
    );
  });

  it('refuses plan text with a link that leaves the repo', async () => {
    const planFile: string = path.join(planDir, 'plan.md');
    const text: string = await readFile(planFile, 'utf8');
    await writeFile(planFile, text.replace('copies rows.', '[x](../../../../../x.md).'));
    expect(await readError(await asApp(`${PLAN}/handoff`))).toBe(
      `The link ../../../../../x.md in docs/plan/${SLUG}/ points outside the repo.`,
    );
  });

  it('says which issues were made when gh fails, and when gh is missing', async () => {
    vi.stubEnv('FAIL_AT', '13');
    const failed: Response = await handOff('github');
    expect(failed.status).toBe(502);
    expect(await readError(failed)).toBe(
      'gh failed: HTTP 401: Bad credentials Already created: https://github.com/acme/app/issues/12.',
    );
    expect(await readFile(path.join(planDir, 'plan.md'), 'utf8')).toContain('status: draft');
    vi.stubEnv('FAIL_AT', '14');
    expect(await readError(await handOff('github'))).toBe('gh failed: HTTP 401: Bad credentials');
    vi.stubEnv('GH_BIN', path.join(ghDir, 'missing'));
    expect(await readError(await handOff('github'))).toMatch(
      /^The GitHub CLI \(gh\) was not found/,
    );
  });
});

describe('an agent asking for handoff', () => {
  it('waits until the user hands off, and 404s an unknown ask', async () => {
    const asked: HandoffAsk = handoffAskSchema.parse(
      await (await asAgent(`${PLAN}/handoff-asks?wait=0`, {})).json(),
    );
    expect(asked).toMatchObject({ status: 'pending', result: null });
    const waiting: Promise<Response> = asAgent(`${PLAN}/handoff-asks/${asked.id}?wait=30`);
    await handOff('agent');
    expect(await (await waiting).json()).toMatchObject({
      status: 'done',
      result: { destination: 'agent' },
    });
    expect((await asAgent(`${PLAN}/handoff-asks/nope`)).status).toBe(404);
    expect((await asAgent('/api/plans/nope/handoff-asks', {})).status).toBe(404);
  });
});
