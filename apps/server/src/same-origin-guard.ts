import { FORBIDDEN, sendError } from './http-errors.ts';

import type { NextFunction, Request, Response } from 'express';

function originHost(origin: string): string {
  try {
    return new URL(origin).host;
  } catch {
    return '';
  }
}

/**
 * Refuses a request a browser sent from another site: its `Origin` must name this server's own
 * host (ADR-006). Requests with no `Origin` (local tools, not browsers) pass; the host guard still
 * applies to them.
 */
export function guardSameOrigin(req: Request, res: Response, next: NextFunction): void {
  const origin: string | undefined = req.headers.origin;
  if (origin === undefined || originHost(origin) === req.headers.host) {
    next();
    return;
  }
  sendError(res, FORBIDDEN, 'Requests from other sites are not allowed.');
}
