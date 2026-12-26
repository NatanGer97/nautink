import { API_ROUTES } from '@nautink/contracts/routes';
import express from 'express';

import { createChatHandler } from './chat-route.ts';
import { createFolderRouter } from './folder-routes.ts';
import { guardHost } from './host-guard.ts';
import { NOT_FOUND, sendError } from './http-errors.ts';
import { createInfoRouter } from './info-routes.ts';
import { parseJsonBody } from './json-body.ts';
import { PlanHub } from './plan-hub.ts';
import { createPlanRouter } from './plan-routes.ts';
import { RepoSelection } from './repo-selection.ts';
import { serveWebApp } from './web-app.ts';

import type { Logger } from './logger.ts';
import type { ProjectFolder } from './project-folder.ts';
import type { Express, Request, Response, Router } from 'express';

export interface AppOptions {
  claudeBin: string;
  codexBin: string;
  logger: Logger;
  /** The codebase Claude may read until `POST /api/repo` changes it; `null` turns repo-aware mode off. */
  repoDir: string | null;
  homeDir: string;
  /** The CLI's working directory when no codebase is selected. */
  workDir: string;
  /** The built web app to serve, or `null` to serve the API only. */
  webDistDir: string | null;
  healthTimeoutMs: number;
  /** The project folder of ADR-004 and its watch. The caller owns it and closes it. */
  projectFolder: ProjectFolder;
  /** The plan routes' token, trusted repos and proposals (ADR-006); made here when left out. */
  planHub?: PlanHub;
}

/** The project folder's routes: its files (ADR-004) and its plans (ADR-006). */
function projectRouters(options: AppOptions): Router[] {
  const { projectFolder, homeDir } = options;
  const hub: PlanHub = options.planHub ?? new PlanHub(homeDir);
  return [
    createFolderRouter({ projectFolder, homeDir }),
    createPlanRouter({ projectFolder, homeDir, hub }),
  ];
}

/** The Express app: the API of PRD §7.4, plus the built web app in production. */
export function createApp(options: AppOptions): Express {
  const app: Express = express();
  const repoSelection: RepoSelection = new RepoSelection(options.repoDir);
  app.disable('x-powered-by');
  app.use(guardHost);
  app.use(parseJsonBody);
  app.use(createInfoRouter({ ...options, repoSelection }));
  app.use(projectRouters(options));
  app.post(API_ROUTES.chat, createChatHandler({ ...options, repoSelection }));
  app.use('/api', (req: Request, res: Response) => {
    sendError(res, NOT_FOUND, `Not found: ${req.method} ${req.originalUrl}`);
  });
  if (options.webDistDir !== null) {
    serveWebApp(app, options.webDistDir);
  }
  return app;
}
