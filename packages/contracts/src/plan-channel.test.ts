import { describe, expect, it } from 'vitest';

import {
  AGENT_MESSAGE_MAX_LENGTH,
  agentInboxEventSchema,
  agentMessageSchema,
  channelEventOf,
  sendMessageRequestSchema,
  sendMessageResponseSchema,
} from './plan-channel.ts';
import { createSseStreamDecoder, encodeSseEvent } from './sse.ts';

import type { AgentMessage } from './plan-channel.ts';

const MESSAGE: AgentMessage = { id: 'm1', slug: 'invites', text: 'Add a risk', sentAt: 1 };

describe('sendMessageRequestSchema', () => {
  it('trims the text', () => {
    expect(sendMessageRequestSchema.parse({ text: '  Add a risk ' })).toEqual({
      text: 'Add a risk',
    });
  });

  it('refuses an empty or too long message', () => {
    expect(() => sendMessageRequestSchema.parse({ text: '   ' })).toThrow('Write a message first.');
    expect(() =>
      sendMessageRequestSchema.parse({ text: 'x'.repeat(AGENT_MESSAGE_MAX_LENGTH + 1) }),
    ).toThrow('at most 20 KB');
  });
});

describe('sendMessageResponseSchema', () => {
  it('needs at least one session that got it', () => {
    expect(sendMessageResponseSchema.parse({ delivered: 2 })).toEqual({ delivered: 2 });
    expect(() => sendMessageResponseSchema.parse({ delivered: 0 })).toThrow();
  });
});

describe('agentInboxEventSchema', () => {
  it('reads a message back from its SSE frame, skipping keep-alive comments', () => {
    const decoder = createSseStreamDecoder(agentInboxEventSchema);
    const frames: string = `: keep-alive\n\n${encodeSseEvent({ type: 'message', ...MESSAGE })}`;
    expect(decoder.push(frames)).toEqual([{ type: 'message', ...MESSAGE }]);
    expect(agentMessageSchema.parse(MESSAGE)).toEqual(MESSAGE);
  });
});

describe('channelEventOf', () => {
  it('puts the text in the content and the plan in attributes', () => {
    expect(channelEventOf(MESSAGE)).toEqual({
      content: 'Add a risk',
      meta: { plan: 'invites', message_id: 'm1' },
    });
  });
});
