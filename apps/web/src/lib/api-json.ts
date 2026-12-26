import { errorResponseSchema } from '@nautink/contracts/server-info';

import type { ErrorResponse } from '@nautink/contracts/server-info';
import type { z } from 'zod';

/** The `fetch` the API clients call; tests pass fakes. */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export const JSON_HEADERS: Readonly<Record<string, string>> = {
  'content-type': 'application/json',
  accept: 'application/json',
};

/** The server's `{ error }` message for a failed response, or a plain one naming the status. */
export async function failureMessage(response: Response, route: string): Promise<string> {
  const fallback: string = `The server answered ${String(response.status)} for ${route}.`;
  try {
    const parsed: z.ZodSafeParseResult<ErrorResponse> = errorResponseSchema.safeParse(
      await response.json(),
    );
    return parsed.success ? parsed.data.error : fallback;
  } catch {
    return fallback;
  }
}

/** The response body checked against `schema`; throws the server's message on a failed response. */
export async function readJson<T>(
  response: Response,
  route: string,
  schema: z.ZodType<T>,
): Promise<T> {
  if (!response.ok) {
    throw new Error(await failureMessage(response, route));
  }
  return schema.parse(await response.json());
}
