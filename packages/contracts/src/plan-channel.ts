import { z } from 'zod';

// Messages from the plan canvas to the coding agent (spike): the user writes in the agent panel, the
// server passes the message to every `nautink mcp` listening in the plan's repo, and the wrapper hands
// it to Claude Code as a channel event (`notifications/claude/channel`).

/** The longest message, in characters: the same 20 KB limit as an item's text. */
export const AGENT_MESSAGE_MAX_LENGTH: number = 20_000;

/** The MCP notification Claude Code reads as a channel event. */
export const CHANNEL_NOTIFICATION: string = 'notifications/claude/channel';

/** `POST /api/plans/:slug/messages`: what the user sends. */
export interface SendMessageRequest {
  text: string;
}

export const sendMessageRequestSchema: z.ZodType<SendMessageRequest> = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Write a message first.')
    .max(AGENT_MESSAGE_MAX_LENGTH, 'A message can be at most 20 KB.'),
});

/** The answer: how many agent sessions got the message. */
export interface SendMessageResponse {
  delivered: number;
}

export const sendMessageResponseSchema: z.ZodType<SendMessageResponse> = z.object({
  delivered: z.number().int().positive(),
});

/** One message on `GET /api/plans/agent-inbox`. */
export interface AgentMessage {
  id: string;
  slug: string;
  text: string;
  sentAt: number;
}

export const agentMessageSchema: z.ZodType<AgentMessage> = z.object({
  id: z.string(),
  slug: z.string(),
  text: z.string(),
  sentAt: z.number(),
});

/** One frame on the inbox stream, as `encodeSseEvent` writes it. */
export const agentInboxEventSchema: z.ZodType<AgentMessage & { type: 'message' }> = z.object({
  type: z.literal('message'),
  id: z.string(),
  slug: z.string(),
  text: z.string(),
  sentAt: z.number(),
});

/** The params of the channel notification: the text, and the plan in attributes Claude sees. */
export interface ChannelEvent {
  content: string;
  meta: Record<string, string>;
}

export function channelEventOf(message: AgentMessage): ChannelEvent {
  return { content: message.text, meta: { plan: message.slug, message_id: message.id } };
}
