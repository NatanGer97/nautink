import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { cp, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createMcpServer, runMcpServer, waitSecondsFrom } from './mcp-server.ts';
import { toolResult } from './tools.ts';
import { makeTempDir, startTestServer } from '../../tests/test-server.ts';
import { PlanHub } from '../plan/plan-hub.ts';
import { writePrivateFile, writeServerFile, serverFilePath } from '../server-file.ts';

import type { McpDeps } from './mcp-server.ts';
import type { TestServer } from '../../tests/test-server.ts';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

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

let home: string;
let project: string;
let hub: PlanHub;
const servers: TestServer[] = [];
const clients: Client[] = [];

beforeEach(async () => {
  home = await makeTempDir('mcp-home');
  project = path.join(home, 'dev', 'app');
  await mkdir(path.join(project, '.git'), { recursive: true });
  await cp(FIXTURE, path.join(project, 'docs', 'plan', SLUG), { recursive: true });
  hub = new PlanHub(home);
});

afterEach(async () => {
  await Promise.all(clients.splice(0).map(async (client: Client) => client.close()));
  await Promise.all(servers.splice(0).map(async (server: TestServer) => server.close()));
});

/** Starts a Nautink test server and writes its server.json, as `startServer` does. */
async function startNautink(): Promise<TestServer> {
  const server: TestServer = await startTestServer({ homeDir: home, planHub: hub });
  servers.push(server);
  writeServerFile(home, {
    pid: process.pid,
    port: Number(new URL(server.url).port),
    token: hub.token,
  });
  return server;
}

function deps(overrides: Partial<McpDeps> = {}): McpDeps {
  return {
    homeDir: home,
    cwd: project,
    env: { NAUTINK_MCP_WAIT_SECONDS: '0', NAUTINK_CHANNEL: 'off' },
    version: '1.2.3',
    launchServer: (): void => {
      throw new Error('Should not start a server.');
    },
    sleep: async () => Promise.resolve(),
    openBrowser: async () => Promise.resolve(null),
    ...overrides,
  };
}

async function connect(options: Partial<McpDeps> = {}): Promise<Client> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await runMcpServer(deps(options), serverSide);
  const client: Client = new Client({ name: 'claude-code', version: '1.0.0' });
  await client.connect(clientSide);
  clients.push(client);
  return client;
}

async function callTool(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
): Promise<CallToolResult> {
  return (await client.callTool({ name, arguments: args })) as CallToolResult;
}

function textOf(result: CallToolResult): string {
  const first: CallToolResult['content'][number] | undefined = result.content[0];
  return first?.type === 'text' ? first.text : '';
}

describe('nautink mcp', () => {
  it('lists the plan tools with instructions', async () => {
    await startNautink();
    const client: Client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name)).toEqual([
      'list_plans',
      'get_plan',
      'validate_diagram',
      'create_plan',
      'open_plan',
      'propose',
      'get_proposal',
      'set_phase',
      'ask_question',
      'get_answer',
      'report_step',
      'handoff',
      'get_handoff',
    ]);
    expect(client.getInstructions()).toMatch(/^Nautink is the user's plan canvas/);
    expect(tools.find((tool) => tool.name === 'propose')?.description).toMatch(/Waits up to 0 s/);
  });

  it('asks the user to allow the repo first, then works in it', async () => {
    await startNautink();
    const client: Client = await connect();
    const refused: CallToolResult = await callTool(client, 'list_plans');
    expect(refused.isError).toBe(true);
    expect(textOf(refused)).toMatch(/Tell the user to answer the prompt in the Nautink app\.$/);
    expect(hub.trust.state().pending[0]?.agent).toBe('claude-code');
    hub.trust.decide(project, true);
    const listed: CallToolResult = await callTool(client, 'list_plans');
    expect(JSON.parse(textOf(listed))).toMatchObject({ folder: project });
    const read: CallToolResult = await callTool(client, 'get_plan', { slug: SLUG });
    expect(JSON.parse(textOf(read))).toMatchObject({
      plan: { meta: { title: 'Team workspaces' } },
    });
  });

  it('proposes, reads the proposal back, creates and opens a plan, and checks diagrams', async () => {
    await startNautink();
    hub.trust.decide(project, true);
    const client: Client = await connect();
    const operations = [
      { op: 'add', item: { kind: 'note', tag: 'idea', text: 'Try it', source: null } },
    ];
    const proposed = JSON.parse(
      textOf(await callTool(client, 'propose', { slug: SLUG, summary: 'One idea', operations })),
    ) as { id: string; status: string; agent: string };
    expect(proposed).toMatchObject({ status: 'pending', agent: 'claude-code' });
    const again = await callTool(client, 'get_proposal', { slug: SLUG, id: proposed.id });
    expect(JSON.parse(textOf(again))).toMatchObject({ id: proposed.id });
    const plan = {
      slug: 'next',
      title: 'Next',
      source: 'idea',
      phases: ['brainstorm'],
      agent: 'claude',
    };
    expect(JSON.parse(textOf(await callTool(client, 'create_plan', plan)))).toEqual({
      slug: 'next',
    });
    expect(await readFile(path.join(project, 'docs/plan/next/plan.md'), 'utf8')).toContain(
      '# Next',
    );
    const check = await callTool(client, 'validate_diagram', { code: 'flowchart LR\n  a --> b' });
    expect(JSON.parse(textOf(check))).toEqual({ isValid: true, error: null, line: null });
    expect((await callTool(client, 'open_plan', { slug: 'nope' })).isError).toBe(true);
  });

  it('moves the plan to a phase, asks the user, and reports steps', async () => {
    await startNautink();
    hub.trust.decide(project, true);
    const client: Client = await connect();
    expect(
      JSON.parse(textOf(await callTool(client, 'set_phase', { slug: SLUG, phase: 'tasks' }))),
    ).toEqual({
      phase: 'tasks',
    });
    const asked = JSON.parse(
      textOf(await callTool(client, 'ask_question', { slug: SLUG, text: 'Seats?' })),
    ) as { id: string; status: string; choices: string[] };
    expect(asked).toMatchObject({ status: 'pending', choices: [] });
    const later = await callTool(client, 'get_answer', { slug: SLUG, id: asked.id });
    expect(JSON.parse(textOf(later))).toMatchObject({ id: asked.id, status: 'pending' });
    await callTool(client, 'report_step', { slug: SLUG, text: 'Read the code' });
    const handoff = JSON.parse(textOf(await callTool(client, 'handoff', { slug: SLUG }))) as {
      id: string;
    };
    expect(handoff).toMatchObject({ status: 'pending', result: null });
    const again = await callTool(client, 'get_handoff', { slug: SLUG, id: handoff.id });
    expect(JSON.parse(textOf(again))).toMatchObject({ id: handoff.id, status: 'pending' });
    expect(hub.activity.list(SLUG).map((line) => [line.actor, line.kind])).toEqual([
      ['claude-code', 'phase'],
      ['claude-code', 'question'],
      ['claude-code', 'step'],
      ['claude-code', 'handoff'],
    ]);
  });

  it('opens a browser when no app tab shows the plan', async () => {
    const server: TestServer = await startNautink();
    hub.trust.decide(project, true);
    const opened: string[] = [];
    const client: Client = await connect({
      openBrowser: async (url: string) => {
        opened.push(url);
        return Promise.resolve(opened.length > 1 ? 'Open it yourself.' : null);
      },
    });
    const open = async (): Promise<unknown> =>
      JSON.parse(textOf(await callTool(client, 'open_plan', { slug: SLUG })));
    const first: unknown = await open();
    expect(first).toEqual({ url: `${server.url}/`, viewers: 0, browser: 'opened' });
    expect(await open()).toMatchObject({ browser: 'Open it yourself.' });
    expect(opened).toEqual([`${server.url}/`, `${server.url}/`]);
    hub.events.subscribe(() => undefined);
    expect(await open()).toEqual({ url: `${server.url}/`, viewers: 1 });
  });
});

describe('finding the Nautink server', () => {
  it('starts the server when none answers, and again when it goes away', async () => {
    hub.trust.decide(project, true);
    writeServerFile(home, { pid: 1, port: 1, token: 'stale' });
    let launches: number = 0;
    const client: Client = await connect({
      launchServer: () => {
        launches += 1;
        hub = new PlanHub(home);
        void startNautink();
      },
      sleep: async () =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, 20);
        }),
    });
    expect((await callTool(client, 'list_plans')).isError).toBeUndefined();
    await servers.splice(0)[0]?.close();
    expect((await callTool(client, 'list_plans')).isError).toBeUndefined();
    expect(launches).toBe(2);
  });

  it('gives up when the server does not start, and refuses another server version', async () => {
    const quiet: Client = await connect({ launchServer: () => undefined, startTimeoutMs: 1000 });
    expect(textOf(await callTool(quiet, 'list_plans'))).toBe(
      'Nautink did not start within 1 s. Run nautink in a terminal to see why.',
    );
    writePrivateFile(serverFilePath(home), '{"pid":1,"port":1,"token":"t","version":9}');
    const other: Client = await connect();
    expect(textOf(await callTool(other, 'get_plan', { slug: SLUG }))).toBe(
      'The running Nautink speaks version 9; this MCP server speaks 1. Restart Nautink.',
    );
  });
});

describe('waitSecondsFrom', () => {
  it('reads NAUTINK_MCP_WAIT_SECONDS', () => {
    expect(waitSecondsFrom({})).toBe(300);
    expect(waitSecondsFrom({ NAUTINK_MCP_WAIT_SECONDS: '12' })).toBe(12);
    expect(() => waitSecondsFrom({ NAUTINK_MCP_WAIT_SECONDS: '1h' })).toThrow(
      "NAUTINK_MCP_WAIT_SECONDS must be a whole number from 0 to 3600, got '1h'.",
    );
    expect(() => createMcpServer(deps({ env: { NAUTINK_MCP_WAIT_SECONDS: '9999' } }))).toThrow();
  });
});

describe('toolResult', () => {
  it('passes the server error on', () => {
    expect(toolResult({ status: 404, body: { error: 'No plan.' } })).toEqual({
      isError: true,
      content: [{ type: 'text', text: 'No plan.' }],
    });
  });
});
