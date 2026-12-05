import { createSseStreamDecoder } from '@nautink/contracts/sse';

import { failureMessage } from './api-json.ts';

import type { FetchLike } from './api-json.ts';
import type { SseStreamDecoder } from '@nautink/contracts/sse';
import type { z } from 'zod';

async function pumpEvents<Event>(
  body: ReadableStream<Uint8Array>,
  schema: z.ZodType<Event>,
  onEvent: (event: Event) => void,
): Promise<void> {
  const reader: ReadableStreamDefaultReader<Uint8Array> = body.getReader();
  const text: TextDecoder = new TextDecoder();
  const frames: SseStreamDecoder<Event> = createSseStreamDecoder(schema);
  for (;;) {
    const { done: isDone, value } = await reader.read();
    frames.push(isDone ? text.decode() : text.decode(value, { stream: true })).forEach(onEvent);
    if (isDone) {
      return;
    }
  }
}

export interface SseFollow<Event> {
  route: string;
  schema: z.ZodType<Event>;
  signal: AbortSignal;
  onEvent: (event: Event) => void;
}

/**
 * Follows an SSE route until `signal` aborts or the stream ends. Throws on a failed request; an
 * abort ends it quietly.
 */
export async function followSse<Event>(
  follow: SseFollow<Event>,
  fetchImpl: FetchLike = fetch,
): Promise<void> {
  try {
    const response: Response = await fetchImpl(follow.route, { signal: follow.signal });
    if (!response.ok || response.body === null) {
      throw new Error(await failureMessage(response, follow.route));
    }
    await pumpEvents(response.body, follow.schema, follow.onEvent);
  } catch (err) {
    if (!follow.signal.aborted) {
      throw err;
    }
  }
}
