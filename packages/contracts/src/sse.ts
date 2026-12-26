import { chatEventSchema } from './chat.ts';

import type { ChatEvent } from './chat.ts';
import type { z } from 'zod';

const FRAME_SEPARATOR: string = '\n\n';

/** Any event the server streams: a `type` that names the SSE event, plus JSON data. */
interface TypedEvent {
  type: string;
}

/** One SSE frame: `event: <type>` and the rest of the event as JSON `data`. */
export function encodeSseEvent(event: TypedEvent): string {
  const { type, ...data } = event;
  return `event: ${type}\ndata: ${JSON.stringify(data)}${FRAME_SEPARATOR}`;
}

/** Reads one frame back into an event `schema` accepts. Throws when it does not. */
export function decodeSseFrame<Event>(frame: string, schema: z.ZodType<Event>): Event {
  let type: string = 'message';
  let data: string = '';
  for (const line of frame.split('\n')) {
    if (line.startsWith('event: ')) {
      type = line.slice('event: '.length);
    } else if (line.startsWith('data: ')) {
      data += line.slice('data: '.length);
    }
  }
  const payload: unknown = data === '' ? {} : JSON.parse(data);
  return schema.parse({ ...(payload as object), type });
}

/** False for an empty frame or one of only comment lines (`: keep-alive`), which carry no event. */
function hasFields(frame: string): boolean {
  return frame.split('\n').some((line: string) => line.trim() !== '' && !line.startsWith(':'));
}

/** Splits a byte stream into SSE frames: push text as it arrives, get every finished event back. */
export interface SseStreamDecoder<Event> {
  push: (chunk: string) => Event[];
}

export function createSseStreamDecoder<Event>(schema: z.ZodType<Event>): SseStreamDecoder<Event> {
  let buffer: string = '';
  return {
    push(chunk: string): Event[] {
      buffer += chunk;
      const frames: string[] = buffer.split(FRAME_SEPARATOR);
      buffer = frames.splice(-1, 1).join('');
      return frames.filter(hasFields).map((frame) => decodeSseFrame(frame, schema));
    },
  };
}

/** A chat event as one SSE frame. */
export function encodeChatEvent(event: ChatEvent): string {
  return encodeSseEvent(event);
}

/** Reads one frame back into a validated chat event. Throws when the frame is not a known event. */
export function decodeChatFrame(frame: string): ChatEvent {
  return decodeSseFrame(frame, chatEventSchema);
}

export type ChatStreamDecoder = SseStreamDecoder<ChatEvent>;

export function createChatStreamDecoder(): ChatStreamDecoder {
  return createSseStreamDecoder(chatEventSchema);
}
