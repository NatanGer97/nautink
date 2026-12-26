import { isLocalHost } from './host-guard.ts';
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
 * Refuses a request a browser sent from another site: its `Origin` must be a page on this machine
 * (`localhost`, `127.0.0.1` or `[::1]`, any port, so the Vite dev server's proxy passes). Requests
 * with no `Origin` (local tools, not browsers) pass; the host guard still applies to them.
 */
export function guardSameOrigin(req: Request, res: Response, next: NextFunction): void {
  const origin: string | undefined = req.headers.origin;
  if (origin === undefined || isLocalHost(originHost(origin))) {
    next();
    return;
  }
  sendError(res, FORBIDDEN, 'Requests from other sites are not allowed.');
}
