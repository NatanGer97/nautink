import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

import {
  CHANNEL_CAPABILITIES,
  CHANNEL_INSTRUCTIONS,
  listenToInbox,
  notifyChannel,
} from './channel.ts';
import { ServerConnection } from './connection.ts';
import { registerPlanTools } from './tools.ts';

import type { ConnectionDeps } from './connection.ts';
import type { ServerOptions } from '@modelcontextprotocol/sdk/server/index.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import type { AgentMessage } from '@nautink/contracts/plan-channel';

// `nautink mcp` (ADR-006): an MCP server on stdio that a coding agent starts. It holds no plan state;
// every tool call goes to the running Nautink server, which it starts when needed.

export interface McpDeps extends ConnectionDeps {
  env: NodeJS.ProcessEnv;
  version: string;
  openBrowser: (url: string) => Promise<string | null>;
}

const DEFAULT_WAIT_SECONDS: number = 300;
const MAX_WAIT_SECONDS: number = 3600;

const INSTRUCTIONS: string = `Nautink is the user's plan canvas. Plans live in docs/plan/<slug>/ of the repo you work in.
Read a plan with get_plan before you change it. Change it only with propose: the user reviews every change in the Nautink app, and nothing is written until they accept. Check Mermaid code with validate_diagram before you propose a diagram. Use open_plan to show the user the plan.
Work phase by phase: call set_phase when a phase's work starts, report_step for each thing you do, and ask_question when you need the user to choose; their answer comes back, or call get_answer later. A chosen option is recorded as an ADR by the user in the app. When the tasks are ready, call handoff: the user hands the plan off and you get a prompt per task.
The first call from a new repo asks the user to allow it; tell them to answer in the app, then call again.`;

/** `NAUTINK_MCP_WAIT_SECONDS`: how long `propose` waits for the user; 300 s when unset. */
export function waitSecondsFrom(env: NodeJS.ProcessEnv): number {
  const text: string | undefined = env.NAUTINK_MCP_WAIT_SECONDS;
  if (text === undefined) {
    return DEFAULT_WAIT_SECONDS;
  }
  if (!/^\d+$/.test(text) || Number(text) > MAX_WAIT_SECONDS) {
    throw new Error(
      `NAUTINK_MCP_WAIT_SECONDS must be a whole number from 0 to ${String(MAX_WAIT_SECONDS)}, got '${text}'.`,
    );
  }
  return Number(text);
}

/** `NAUTINK_CHANNEL=off` turns the canvas-to-session channel off; it is on otherwise. */
export function isChannelOn(env: NodeJS.ProcessEnv): boolean {
  return env.NAUTINK_CHANNEL !== 'off';
}

/** Once the client has connected, passes the user's canvas messages to it until it goes away. */
function startChannel(server: McpServer, connection: ServerConnection, deps: McpDeps): void {
  const protocol: McpServer['server'] = server.server;
  let isStopped: boolean = false;
  protocol.onclose = (): void => {
    isStopped = true;
  };
  protocol.oninitialized = (): void => {
    void listenToInbox({
      connection,
      sleep: deps.sleep,
      agent: () => protocol.getClientVersion()?.name ?? 'An agent',
      onMessage: async (message: AgentMessage) => notifyChannel(server, message),
      isStopped: () => isStopped,
    });
  };
}

function serverOptions(isChannel: boolean): ServerOptions {
  if (!isChannel) {
    return { instructions: INSTRUCTIONS };
  }
  return {
    capabilities: CHANNEL_CAPABILITIES,
    instructions: `${INSTRUCTIONS}\n${CHANNEL_INSTRUCTIONS}`,
  };
}

/** The MCP server with the plan tools, and the channel when it is on. */
export function createMcpServer(deps: McpDeps): McpServer {
  const isChannel: boolean = isChannelOn(deps.env);
  const server: McpServer = new McpServer(
    { name: 'nautink', version: deps.version },
    serverOptions(isChannel),
  );
  const connection: ServerConnection = new ServerConnection(deps);
  registerPlanTools(server, {
    connection,
    waitSeconds: waitSecondsFrom(deps.env),
    openBrowser: deps.openBrowser,
  });
  if (isChannel) {
    startChannel(server, connection, deps);
  }
  return server;
}

/** Serves the plan tools on `transport` (stdio for `nautink mcp`). */
export async function runMcpServer(deps: McpDeps, transport: Transport): Promise<void> {
  await createMcpServer(deps).connect(transport);
}
