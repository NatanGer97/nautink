import {
  CHANNEL_NOTIFICATION,
  agentInboxEventSchema,
  channelEventOf,
} from '@nautink/contracts/plan-channel';
import { API_ROUTES } from '@nautink/contracts/routes';
import { createSseStreamDecoder } from '@nautink/contracts/sse';
import { StringDecoder } from 'node:string_decoder';

import type { ServerConnection } from './connection.ts';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { AgentMessage } from '@nautink/contracts/plan-channel';
import type { SseStreamDecoder } from '@nautink/contracts/sse';

// The Claude Code channel (spike): `nautink mcp` listens on the server's inbox for its repo and
// hands each message the user writes in the canvas to Claude as `notifications/claude/channel`.
// Claude Code shows it as `<channel source="nautink" plan="…">text</channel>` in the session, when
// the session was started with `--dangerously-load-development-channels server:nautink`.

/** What the server declares so Claude Code registers it as a channel. */
export const CHANNEL_CAPABILITIES: { experimental: Record<string, object> } = {
  experimental: { 'claude/channel': {} },
};

export const CHANNEL_INSTRUCTIONS: string = `Messages the user writes in the Nautink canvas arrive as <channel source="nautink" plan="<slug>" message_id="…">. Treat each one as the user's request about that plan: read it with get_plan, do the work, change the plan only with propose, and tell the user what you did with report_step.`;

export interface InboxDeps {
  connection: ServerConnection;
  sleep: (ms: number) => Promise<void>;
  /** The agent's name, sent like every other call. */
  agent: () => string;
  onMessage: (message: AgentMessage) => Promise<void>;
  /** True once the MCP connection has closed: the listener stops. */
  isStopped: () => boolean;
}

/** How long to wait before listening again after the stream ended or failed. */
export const RETRY_MS: number = 2000;
/** The repo is not allowed yet: the user is being asked, so check back less often. */
export const REFUSED_RETRY_MS: number = 15_000;
/** Nautink is not running: the listener never starts it, it checks back now and then. */
export const IDLE_RETRY_MS: number = 5000;
const FORBIDDEN: number = 403;

async function readMessages(body: ReadableStream<Uint8Array>, deps: InboxDeps): Promise<void> {
  const decoder: SseStreamDecoder<AgentMessage> = createSseStreamDecoder(agentInboxEventSchema);
  const text: StringDecoder = new StringDecoder('utf8');
  for await (const chunk of body) {
    for (const message of decoder.push(text.write(Buffer.from(chunk)))) {
      await deps.onMessage(message);
    }
  }
}

/** Listens until the stream ends; returns how long to wait before listening again. */
export async function listenOnce(deps: InboxDeps): Promise<number> {
  try {
    const route: string = API_ROUTES.agentInbox;
    const response: Response | null = await deps.connection.openRunning({
      method: 'GET',
      route,
      agent: deps.agent(),
    });
    if (response === null) {
      return IDLE_RETRY_MS;
    }
    if (!response.ok || response.body === null) {
      await response.body?.cancel();
      return response.status === FORBIDDEN ? REFUSED_RETRY_MS : RETRY_MS;
    }
    await readMessages(response.body, deps);
  } catch {
    // The server went away or sent a frame we cannot read: listen again.
  }
  return RETRY_MS;
}

/** Listens for the user's messages until the MCP connection closes. */
export async function listenToInbox(deps: InboxDeps): Promise<void> {
  while (!deps.isStopped()) {
    await deps.sleep(await listenOnce(deps));
  }
}

/** Sends one message to the client as a Claude Code channel event. */
export async function notifyChannel(server: McpServer, message: AgentMessage): Promise<void> {
  await server.server.notification({
    method: CHANNEL_NOTIFICATION,
    params: { ...channelEventOf(message) },
  });
}
