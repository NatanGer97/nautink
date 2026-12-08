/** Every HTTP route the server exposes. The web app and the server both import these. */
export interface ApiRoutes {
  readonly info: '/api/info';
  readonly health: '/api/health';
  readonly repo: '/api/repo';
  readonly chat: '/api/chat';
  readonly models: '/api/models';
  readonly folder: '/api/folder';
  readonly files: '/api/files';
  readonly fileContent: '/api/files/content';
  readonly fileEvents: '/api/files/events';
  readonly plans: '/api/plans';
  readonly planEvents: '/api/plans/events';
  readonly planTrust: '/api/plans/trust';
  readonly agentInbox: '/api/plans/agent-inbox';
  readonly diagramCheck: '/api/diagrams/check';
}

export const API_ROUTES: ApiRoutes = {
  info: '/api/info',
  health: '/api/health',
  repo: '/api/repo',
  chat: '/api/chat',
  models: '/api/models',
  folder: '/api/folder',
  files: '/api/files',
  fileContent: '/api/files/content',
  fileEvents: '/api/files/events',
  plans: '/api/plans',
  planEvents: '/api/plans/events',
  planTrust: '/api/plans/trust',
  agentInbox: '/api/plans/agent-inbox',
  diagramCheck: '/api/diagrams/check',
};

export type ApiRoute = ApiRoutes[keyof ApiRoutes];
