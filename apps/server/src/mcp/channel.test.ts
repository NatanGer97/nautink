import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { cp, mkdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { IDLE_RETRY_MS, REFUSED_RETRY_MS, RETRY_MS, listenOnce } from './channel.ts';
import { ServerConnection } from './connection.ts';
import { isChannelOn, runMcpServer } from './mcp-server.ts';
import { APP_PAGE, makeTempDir, startTestServer } from '../../tests/test-server.ts';
import { ProjectFolder } from '../folder/project-folder.ts';
import { PlanHub } from '../plan/plan-hub.ts';
import { writeServerFile } from '../server-file.ts';

import type { InboxDeps } from './channel.ts';
import type { McpDeps } from './mcp-server.ts';
import type { TestServer } from '../../tests/test-server.ts';
import type { JSONRPCNotification } from '@modelcontextprotocol/sdk/types.js';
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
const SLUG: string = 'team-workspaces';
const TICK_MS: number = 10;
const OK: number = 200;

let home: string;
let project: string;
let hub: PlanHub;
const servers: TestServer[] = [];
const clients: Client[] = [];

beforeEach(async () => {
  home = await makeTempDir('channel-mcp-home');
  project = path.join(home, 'dev', 'app');
  await mkdir(path.join(project, '.git'), { recursive: true });
  await cp(FIXTURE, path.join(project, 'docs', 'plan', SLUG), { recursive: true });
  hub = new PlanHub(home);
});

afterEach(async () => {
  await Promise.all(clients.splice(0).map(async (client: Client) => client.close()));
  await Promise.all(servers.splice(0).map(async (server: TestServer) => server.close()));
});

async function tick(): Promise<void> {
  await new Promise<void>((resolve) => {
    setTimeout(resolve, TICK_MS);
  });
}

async function startNautink(): Promise<TestServer> {
  const projectFolder: ProjectFolder = new ProjectFolder();
  projectFolder.set(project);
  const server: TestServer = await startTestServer({ homeDir: home, planHub: hub, projectFolder });
  servers.push(server);
  writeServerFile(home, {
    pid: process.pid,
    port: Number(new URL(server.url).port),
    token: hub.token,
  });
  return server;
}

function mcpDeps(env: NodeJS.ProcessEnv = {}): McpDeps {
  return {
    homeDir: home,
    cwd: project,
    env,
    version: '1.2.3',
    launchServer: (): void => {
      throw new Error('The channel must not start a server.');
    },
    sleep: tick,
    openBrowser: async () => Promise.resolve(null),
  };
}

async function connect(
  env: NodeJS.ProcessEnv = {},
): Promise<{ client: Client; seen: JSONRPCNotification[] }> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await runMcpServer(mcpDeps(env), serverSide);
  const client: Client = new Client({ name: 'claude-code', version: '1.0.0' });
  const seen: JSONRPCNotification[] = [];
  client.fallbackNotificationHandler = async (notification): Promise<void> => {
    seen.push(notification as JSONRPCNotification);
    await Promise.resolve();
  };
  await client.connect(clientSide);
  clients.push(client);
  return { client, seen };
}

/** Sends from the app until a listening session gets it. */
async function sendFromApp(server: TestServer, text: string): Promise<void> {
  for (;;) {
    const response: Response = await fetch(`${server.url}/api/plans/${SLUG}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...APP_PAGE },
      body: JSON.stringify({ text }),
    });
    if (response.status === OK) {
      return;
    }
    await tick();
  }
}

function inboxDeps(onMessage: (message: AgentMessage) => Promise<void>): InboxDeps {
  return {
    connection: new ServerConnection(mcpDeps()),
    sleep: tick,
    agent: () => 'claude-code',
    onMessage,
    isStopped: () => false,
  };
}

describe('the Claude Code channel', () => {
  it('declares the channel and passes a canvas message to the session', async () => {
    hub.trust.decide(project, true);
    const server: TestServer = await startNautink();
    const { client, seen } = await connect();
    expect(client.getServerCapabilities()?.experimental).toEqual({ 'claude/channel': {} });
    expect(client.getInstructions()).toContain('<channel source="nautink"');
    await sendFromApp(server, 'Add a risk about invites');
    while (seen.length === 0) {
      await tick();
    }
    expect(seen[0]).toMatchObject({
      method: 'notifications/claude/channel',
      params: { content: 'Add a risk about invites', meta: { plan: SLUG } },
    });
  });

  it('is off with NAUTINK_CHANNEL=off', async () => {
    expect(isChannelOn({ NAUTINK_CHANNEL: 'off' })).toBe(false);
    const { client } = await connect({ NAUTINK_CHANNEL: 'off' });
    expect(client.getServerCapabilities()?.experimental).toBeUndefined();
  });
});

describe('listenOnce', () => {
  it('waits without starting Nautink when it is not running', async () => {
    expect(await listenOnce(inboxDeps(async () => Promise.resolve()))).toBe(IDLE_RETRY_MS);
    writeServerFile(home, { pid: process.pid, port: 1, token: 'stale' });
    expect(await listenOnce(inboxDeps(async () => Promise.resolve()))).toBe(IDLE_RETRY_MS);
  });

  it('checks back less often while the repo is not allowed', async () => {
    await startNautink();
    expect(await listenOnce(inboxDeps(async () => Promise.resolve()))).toBe(REFUSED_RETRY_MS);
  });

  it('listens again when the stream ends or a message cannot be handed on', async () => {
    hub.trust.decide(project, true);
    const server: TestServer = await startNautink();
    const listening: Promise<number> = listenOnce(
      inboxDeps(async () => Promise.reject(new Error('The client went away.'))),
    );
    await sendFromApp(server, 'Hello');
    expect(await listening).toBe(RETRY_MS);
  });
});
