import { sendMessageRequestSchema } from '@nautink/contracts/plan-channel';
import { encodeSseEvent } from '@nautink/contracts/sse';
import { randomUUID } from 'node:crypto';

import { agentRepo, callerOf } from './plan-access.ts';
import { readPlanFolder } from './plan-files.ts';
import { CONFLICT, bodyOf, slugOf } from './plan-route-kit.ts';
import { FORBIDDEN, sendError } from '../http/http-errors.ts';

import type { PlanCaller } from './plan-access.ts';
import type { PlanHandler, PlanRouteOptions } from './plan-route-kit.ts';
import type {
  AgentMessage,
  SendMessageRequest,
  SendMessageResponse,
} from '@nautink/contracts/plan-channel';
import type { Request, Response } from 'express';

// Messages from the canvas to the coding agent (spike): `nautink mcp` listens on the inbox stream
// for its repo, and the user sends from the agent panel. The wrapper hands each message to Claude
// Code as a channel event.

export interface ChannelRouteOptions extends PlanRouteOptions {
  homeDir: string;
}

const OK: number = 200;
/** A comment line now and then, so a dead connection is noticed and proxies keep it open. */
const KEEP_ALIVE_MS: number = 25_000;

const SSE_HEADERS: Readonly<Record<string, string>> = {
  'Content-Type': 'text/event-stream',
  'Cache-Control': 'no-cache',
  Connection: 'keep-alive',
};

/** The command that starts Claude Code with the Nautink channel, for the error the user sees. */
export const CHANNEL_COMMAND: string =
  'claude --dangerously-load-development-channels server:nautink';

/** Streams the messages for `repo` on `res` until the request closes. */
function streamInbox(
  ...[options, repo, req, res]: [ChannelRouteOptions, string, Request, Response]
): void {
  res.writeHead(OK, SSE_HEADERS);
  res.flushHeaders();
  const stop: () => void = options.hub.inbox.listen(repo, (message: AgentMessage) => {
    res.write(encodeSseEvent({ type: 'message', ...message }));
  });
  const timer: NodeJS.Timeout = setInterval(() => {
    res.write(': keep-alive\n\n');
  }, KEEP_ALIVE_MS);
  req.on('close', () => {
    clearInterval(timer);
    stop();
  });
}

/** `GET /api/plans/agent-inbox`: the user's messages for the agent's repo, until it goes away. */
export function inboxHandler(options: ChannelRouteOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const caller: PlanCaller = callerOf(res);
    if (caller.kind !== 'agent') {
      sendError(res, FORBIDDEN, 'Only the Nautink MCP server may listen for messages.');
      return;
    }
    streamInbox(options, await agentRepo(caller.cwd, options.homeDir), req, res);
  };
}

/** Gives the user's text to the sessions in `repo`; returns how many got it. */
function deliver(
  ...[options, repo, slug, text]: [ChannelRouteOptions, string, string, string]
): number {
  const message: AgentMessage = { id: randomUUID(), slug, text, sentAt: Date.now() };
  const delivered: number = options.hub.inbox.send(repo, message);
  if (delivered > 0) {
    options.hub.activity.add(slug, { actor: 'You', kind: 'message', text });
  }
  return delivered;
}

function nobodyListening(repo: string): string {
  return `No Claude Code session is listening in ${repo}. Start one there with: ${CHANNEL_COMMAND}`;
}

/** `POST /api/plans/<slug>/messages`: the user writes to the agent sessions in the plan's repo. */
export function sendMessageHandler(options: ChannelRouteOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const request: SendMessageRequest | null = bodyOf(req, res, sendMessageRequestSchema);
    if (request === null) {
      return;
    }
    const repo: string = options.projectFolder.require();
    await readPlanFolder(repo, slugOf(req));
    const delivered: number = deliver(options, repo, slugOf(req), request.text);
    if (delivered === 0) {
      sendError(res, CONFLICT, nobodyListening(repo));
      return;
    }
    const body: SendMessageResponse = { delivered };
    res.json(body);
  };
}
