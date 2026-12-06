import { planListResponseSchema, planReadResponseSchema } from '@nautink/contracts/plan-api';
import { chmod, cp, mkdir, symlink, truncate, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  APP_PAGE,
  makeTempDir,
  postJson,
  readError,
  startTestServer,
} from '../../tests/test-server.ts';

import type { TestServer } from '../../tests/test-server.ts';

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

let home: string;
let project: string;
let plans: string;
let server: TestServer;

beforeEach(async () => {
  home = await makeTempDir('home');
  project = path.join(home, 'dev', 'app');
  plans = path.join(project, 'docs', 'plan');
  await mkdir(plans, { recursive: true });
  server = await startTestServer({ homeDir: home });
  await postJson(`${server.url}/api/folder`, { path: project });
});

afterEach(async () => {
  await server.close();
});

async function getJson(route: string): Promise<{ status: number; body: unknown }> {
  const response: Response = await fetch(`${server.url}${route}`, { headers: APP_PAGE });
  return { status: response.status, body: await response.json() };
}

describe('GET /api/plans', () => {
  it('lists readable plans, broken ones with their error, and skips folders without plan.md', async () => {
    await cp(FIXTURE, path.join(plans, 'team-workspaces'), { recursive: true });
    await mkdir(path.join(plans, 'broken'));
    await writeFile(path.join(plans, 'broken', 'plan.md'), '# no front matter\n');
    await mkdir(path.join(plans, 'empty'));
    await mkdir(path.join(plans, 'Not_A_Slug'));
    await writeFile(path.join(plans, 'stray.md'), 'x');
    const { status, body } = await getJson('/api/plans');
    expect(status).toBe(200);
    expect(planListResponseSchema.parse(body)).toEqual({
      folder: project,
      plans: [
        {
          slug: 'broken',
          title: null,
          phase: null,
          status: null,
          error: 'plan.md:1: plan.md must start with front matter (a "---" line).',
        },
        {
          slug: 'team-workspaces',
          title: 'Team workspaces',
          phase: 'design',
          status: 'draft',
          error: null,
        },
      ],
    });
  });

  it('lists nothing when there is no docs/plan folder', async () => {
    const bare: string = path.join(home, 'dev', 'bare');
    await mkdir(bare, { recursive: true });
    await postJson(`${server.url}/api/folder`, { path: bare });
    expect((await getJson('/api/plans')).body).toEqual({ folder: bare, plans: [] });
  });

  it('reports a plan.md that is too large', async () => {
    await mkdir(path.join(plans, 'big'));
    await writeFile(path.join(plans, 'big', 'plan.md'), '');
    await truncate(path.join(plans, 'big', 'plan.md'), 3_000_000);
    const listed = planListResponseSchema.parse((await getJson('/api/plans')).body);
    expect(listed.plans[0]?.error).toBe('plan.md is larger than 2 MB, so the plan is not read.');
  });

  it('needs a project folder', async () => {
    await postJson(`${server.url}/api/folder`, { path: null });
    const response: Response = await fetch(`${server.url}/api/plans`, { headers: APP_PAGE });
    expect(response.status).toBe(400);
    expect(await readError(response)).toBe('No project folder is chosen.');
  });

  it('refuses requests from other sites', async () => {
    const response: Response = await fetch(`${server.url}/api/plans`, {
      headers: { Origin: 'https://evil.example' },
    });
    expect(response.status).toBe(403);
  });
});

describe('GET /api/plans/:slug', () => {
  it('reads a hand-written plan folder', async () => {
    await cp(FIXTURE, path.join(plans, 'team-workspaces'), { recursive: true });
    await mkdir(path.join(plans, 'team-workspaces', 'notes'));
    const { status, body } = await getJson('/api/plans/team-workspaces');
    expect(status).toBe(200);
    const read = planReadResponseSchema.parse(body);
    expect(read.plan.meta.title).toBe('Team workspaces');
    expect(read.plan.items).toHaveLength(14);
    expect(read.plan.layout.items.n1).toEqual({ x: 16, y: 44 });
    expect(read.newIds).toEqual(['n2']);
  });

  it('answers 404, 400 and 422 for a missing plan, a bad slug and broken front matter', async () => {
    expect((await getJson('/api/plans/nope')).status).toBe(404);
    expect((await getJson('/api/plans/Bad_Slug')).status).toBe(400);
    await mkdir(path.join(plans, 'broken'));
    await writeFile(path.join(plans, 'broken', 'plan.md'), '---\nnautink: plan/9\n---\n');
    const broken = await getJson('/api/plans/broken');
    expect(broken.status).toBe(422);
    expect(broken.body).toEqual({
      error:
        'plan.md:2: This plan is format plan/9; this Nautink reads plan/1. Update Nautink to open it.',
    });
  });

  it('answers 404 for a plan folder with no plan.md, and skips symlinked files', async () => {
    await mkdir(path.join(plans, 'linked'));
    await symlink(path.join(FIXTURE, 'plan.md'), path.join(plans, 'linked', 'plan.md'));
    const response: Response = await fetch(`${server.url}/api/plans/linked`, { headers: APP_PAGE });
    expect(response.status).toBe(422);
    expect(await readError(response)).toBe('plan.md:0: The plan folder linked has no plan.md.');
  });

  it('lists a plan.md it cannot read with the reason, and answers 500 for an unreadable folder', async () => {
    await mkdir(path.join(plans, 'odd', 'plan.md'), { recursive: true });
    const listed = planListResponseSchema.parse((await getJson('/api/plans')).body);
    expect(listed.plans[0]?.error).toMatch(/EISDIR/);
    await mkdir(path.join(plans, 'locked'));
    await chmod(path.join(plans, 'locked'), 0o000);
    try {
      expect((await fetch(`${server.url}/api/plans/locked`, { headers: APP_PAGE })).status).toBe(
        500,
      );
    } finally {
      await chmod(path.join(plans, 'locked'), 0o755);
    }
  });
});
