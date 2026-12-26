import { activityListResponseSchema } from '@nautink/contracts/plan-agent';
import { agentInboxEventSchema } from '@nautink/contracts/plan-channel';
import { createSseStreamDecoder } from '@nautink/contracts/sse';
import { cp, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { TextDecoder } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CHANNEL_COMMAND } from './plan-channel-routes.ts';
import { PlanHub } from './plan-hub.ts';
import { APP_PAGE, makeTempDir, readError, startTestServer } from '../../tests/test-server.ts';
import { ProjectFolder } from '../folder/project-folder.ts';

import type { TestServer } from '../../tests/test-server.ts';
import type { AgentMessage } from '@nautink/contracts/plan-channel';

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
const STATUS: Readonly<Record<string, number>> = {
  ok: 200,
  badRequest: 400,
  forbidden: 403,
  conflict: 409,
};

let home: string;
let project: string;
let hub: PlanHub;
let server: TestServer;

beforeEach(async () => {
  home = await makeTempDir('channel-home');
  project = path.join(home, 'dev', 'app');
  await mkdir(path.join(project, '.git'), { recursive: true });
  await cp(FIXTURE, path.join(project, 'docs', 'plan', SLUG), { recursive: true });
  hub = new PlanHub(home, TOKEN);
  hub.trust.decide(project, true);
  const projectFolder: ProjectFolder = new ProjectFolder();
  projectFolder.set(project);
  server = await startTestServer({ homeDir: home, planHub: hub, projectFolder });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await server.close();
});

const AGENT: Record<string, string> = {
  Authorization: `Bearer ${TOKEN}`,
  'x-nautink-agent': 'claude-code',
};

/** Opens the agent's inbox stream; `next` reads the next message. */
async function listen(): Promise<{ next: () => Promise<AgentMessage>; stop: () => void }> {
  const controller: AbortController = new AbortController();
  const response: Response = await fetch(`${server.url}/api/plans/agent-inbox`, {
    headers: { ...AGENT, 'x-nautink-cwd': path.join(project, 'docs') },
    signal: controller.signal,
  });
  expect(response.headers.get('content-type')).toBe('text/event-stream');
  const reader = (response.body as ReadableStream<Uint8Array>).getReader();
  const decoder = createSseStreamDecoder(agentInboxEventSchema);
  const text: TextDecoder = new TextDecoder();
  const seen: AgentMessage[] = [];
  return {
    next: async (): Promise<AgentMessage> => {
      while (seen.length === 0) {
        seen.push(...decoder.push(text.decode((await reader.read()).value)));
      }
      return seen.shift()!;
    },
    stop: (): void => {
      controller.abort();
    },
  };
}

async function send(text: string, headers: Record<string, string> = APP_PAGE): Promise<Response> {
  return fetch(`${server.url}/api/plans/${SLUG}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ text }),
  });
}

describe('the agent inbox', () => {
  it('passes the user message to the session listening in the plan repo', async () => {
    const inbox = await listen();
    const response: Response = await send(' Add a risk about invites ');
    expect(response.status).toBe(STATUS.ok);
    expect(await response.json()).toEqual({ delivered: 1 });
    expect(await inbox.next()).toMatchObject({ slug: SLUG, text: 'Add a risk about invites' });
    inbox.stop();
    const activity: Response = await fetch(`${server.url}/api/plans/${SLUG}/activity`, {
      headers: APP_PAGE,
    });
    const lines = activityListResponseSchema.parse(await activity.json()).activity;
    expect(lines.at(-1)).toMatchObject({ actor: 'You', kind: 'message' });
  });

  it('keeps a quiet stream alive with comments the listener skips', async () => {
    const timers = vi.spyOn(globalThis, 'setInterval');
    const inbox = await listen();
    const keepAlive = timers.mock.calls.at(-1)?.[0] as () => void;
    keepAlive();
    await send('Still there?');
    expect(await inbox.next()).toMatchObject({ text: 'Still there?' });
    inbox.stop();
  });

  it('answers 409 with the command to run when no session listens', async () => {
    const response: Response = await send('Hello');
    expect(response.status).toBe(STATUS.conflict);
    expect(await readError(response)).toContain(CHANNEL_COMMAND);
  });

  it('refuses an empty message', async () => {
    expect((await send('  ')).status).toBe(STATUS.badRequest);
  });

  it('lets only the MCP server listen, and only the app send', async () => {
    const asApp: Response = await fetch(`${server.url}/api/plans/agent-inbox`, {
      headers: APP_PAGE,
    });
    expect(asApp.status).toBe(STATUS.forbidden);
    const asAgent: Response = await send('Hello', {
      ...AGENT,
      'x-nautink-cwd': project,
    });
    expect(asAgent.status).toBe(STATUS.forbidden);
  });
});
