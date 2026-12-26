import { planAgentSchema, planPhaseSchema, planSlugSchema } from '@nautink/contracts/plan';
import { NOT_ALLOWED } from '@nautink/contracts/plan-events';
import { planOperationsSchema, proposalsUrl } from '@nautink/contracts/plan-proposal';
import { API_ROUTES } from '@nautink/contracts/routes';
import { z } from 'zod';

import { workTools } from './work-tools.ts';

import type { ApiAnswer, ServerConnection } from './connection.ts';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

// The plan tools an agent sees (PRD-plan-canvas §11): read a plan, start one, show it, propose
// changes the user reviews, and check Mermaid code first.

export interface ToolDeps {
  connection: ServerConnection;
  /** Seconds `propose` and `get_proposal` wait for the user before they answer `pending`. */
  waitSeconds: number;
  /** Resolves to a hint when no browser could be opened, else `null`. */
  openBrowser: (url: string) => Promise<string | null>;
}

export type ToolArgs = Record<string, unknown>;

/** One tool: what the agent sees, and the server call it makes. */
export interface PlanTool {
  name: string;
  description: string;
  inputSchema: z.ZodRawShape;
  call: (args: ToolArgs, agent: string) => Promise<ApiAnswer>;
}

export interface ToolRequest {
  method: 'GET' | 'POST';
  route: (args: ToolArgs) => string;
  body?: (args: ToolArgs, agent: string) => unknown;
}

const HTTP_OK: number = 200;
const HTTP_OK_MAX: number = 299;
const JSON_INDENT: number = 2;

const ITEM_FIELDS: string = `Item fields by kind:
- note: tag (goal|constraint|risk|finding|idea), text, source (http(s) link, repo path, or null)
- question: text, choices (list), answer (or null)
- option: group (or null), title, status (open|chosen|rejected), pros, cons
- section: heading, markdown (no # or ## headings inside)
- diagram: code (Mermaid), diagramKind (current|target); the title comes from the code's front matter
- task: key (T1, T2…), title, dependsOn (task keys), assignee (or null), touches (paths), acceptance
Text fields are one line, at most 20 KB. Leave out "id" to get a new one.`;

function slugRoute(suffix: string = ''): (args: ToolArgs) => string {
  return (args: ToolArgs): string => `/api/plans/${String(args.slug)}${suffix}`;
}

function withArgs(args: ToolArgs): unknown {
  return args;
}

/** A tool that makes one server call. */
export function apiTool(
  deps: ToolDeps,
  tool: Omit<PlanTool, 'call'>,
  request: ToolRequest,
): PlanTool {
  return {
    ...tool,
    call: async (args: ToolArgs, agent: string): Promise<ApiAnswer> =>
      deps.connection.send({
        method: request.method,
        route: request.route(args),
        agent,
        ...(request.body === undefined ? {} : { body: request.body(args, agent) }),
      }),
  };
}

const GET_PLAN: Omit<PlanTool, 'call'> = {
  name: 'get_plan',
  description:
    'Reads one plan: its meta, items (with ids) and problems. Read it before you propose.',
  inputSchema: { slug: planSlugSchema },
};

function readTools(deps: ToolDeps): PlanTool[] {
  const description: string = 'Lists the plans in docs/plan/ of the repo you work in.';
  return [
    apiTool(
      deps,
      { name: 'list_plans', description, inputSchema: {} },
      { method: 'GET', route: () => API_ROUTES.plans },
    ),
    apiTool(deps, GET_PLAN, { method: 'GET', route: slugRoute() }),
  ];
}

function checkTools(deps: ToolDeps): PlanTool[] {
  return [
    apiTool(
      deps,
      {
        name: 'validate_diagram',
        description:
          'Checks Mermaid code with Mermaid itself. Use it before you propose a diagram.',
        inputSchema: { code: z.string() },
      },
      { method: 'POST', route: () => API_ROUTES.diagramCheck, body: withArgs },
    ),
  ];
}

const CREATE_PLAN_INPUT: z.ZodRawShape = {
  slug: planSlugSchema,
  title: z.string(),
  source: z.string().describe('A ticket link, or "idea".'),
  phases: z.array(planPhaseSchema),
  agent: planAgentSchema.describe('The agent that runs the plan: claude or codex.'),
};

/** Shows the plan in the app, opening a browser when no tab of the app is open. */
async function openPlan(deps: ToolDeps, args: ToolArgs, agent: string): Promise<ApiAnswer> {
  const route: string = slugRoute('/open')(args);
  const answer: ApiAnswer = await deps.connection.send({ method: 'POST', route, agent });
  const body: { url?: unknown; viewers?: unknown } = answer.body as { viewers?: unknown };
  if (answer.status !== HTTP_OK || body.viewers !== 0) {
    return answer;
  }
  const hint: string | null = await deps.openBrowser(String(body.url));
  return { status: answer.status, body: { ...body, browser: hint ?? 'opened' } };
}

function planTools(deps: ToolDeps): PlanTool[] {
  const description: string = 'Starts a plan folder docs/plan/<slug>/ with its plan.md.';
  return [
    apiTool(
      deps,
      { name: 'create_plan', description, inputSchema: CREATE_PLAN_INPUT },
      { method: 'POST', route: () => API_ROUTES.plans, body: withArgs },
    ),
    {
      name: 'open_plan',
      description: 'Shows the plan to the user in the Nautink app.',
      inputSchema: { slug: planSlugSchema },
      call: async (args: ToolArgs, agent: string) => openPlan(deps, args, agent),
    },
  ];
}

function proposeTool(deps: ToolDeps): PlanTool {
  const wait: string = String(deps.waitSeconds);
  return apiTool(
    deps,
    {
      name: 'propose',
      description: `Proposes changes to a plan. The user reviews them in the Nautink app; nothing is written until they accept. Waits up to ${wait} s for the decision, then answers "pending": call get_proposal later.\nOperations: {op:"add", item:{kind,...}}, {op:"change", id, set:{...}}, {op:"remove", id}.\n${ITEM_FIELDS}`,
      inputSchema: { slug: planSlugSchema, summary: z.string(), operations: planOperationsSchema },
    },
    {
      method: 'POST',
      route: (args: ToolArgs) => `${proposalsUrl(String(args.slug))}?wait=${wait}`,
      body: (args: ToolArgs, agent: string) => ({
        agent,
        summary: args.summary,
        operations: args.operations,
      }),
    },
  );
}

function getProposalTool(deps: ToolDeps): PlanTool {
  const wait: string = String(deps.waitSeconds);
  return apiTool(
    deps,
    {
      name: 'get_proposal',
      description: `Reads a proposal, waiting up to ${wait} s for the user's decision.`,
      inputSchema: { slug: planSlugSchema, id: z.string() },
    },
    {
      method: 'GET',
      route: (args: ToolArgs) => `${proposalsUrl(String(args.slug), String(args.id))}?wait=${wait}`,
    },
  );
}

/** The plan tools of `nautink mcp`. */
export function allTools(deps: ToolDeps): PlanTool[] {
  return [
    ...readTools(deps),
    ...checkTools(deps),
    ...planTools(deps),
    proposeTool(deps),
    getProposalTool(deps),
    ...workTools(deps),
  ];
}

/** The tool's answer for the agent: the JSON body, or the error with what to do next. */
export function toolResult(answer: ApiAnswer): CallToolResult {
  if (answer.status <= HTTP_OK_MAX) {
    return { content: [{ type: 'text', text: JSON.stringify(answer.body, null, JSON_INDENT) }] };
  }
  const body: { error?: unknown; code?: unknown } = answer.body as { error?: unknown };
  const hint: string =
    body.code === NOT_ALLOWED ? ' Tell the user to answer the prompt in the Nautink app.' : '';
  return { isError: true, content: [{ type: 'text', text: `${String(body.error)}${hint}` }] };
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Adds the plan tools to the MCP server. The agent's name is the MCP client's name. */
export function registerPlanTools(server: McpServer, deps: ToolDeps): void {
  for (const tool of allTools(deps)) {
    server.registerTool(
      tool.name,
      { description: tool.description, inputSchema: tool.inputSchema },
      async (args: ToolArgs): Promise<CallToolResult> => {
        const agent: string = server.server.getClientVersion()?.name ?? 'An agent';
        try {
          return toolResult(await tool.call(args, agent));
        } catch (err) {
          return { isError: true, content: [{ type: 'text', text: messageOf(err) }] };
        }
      },
    );
  }
}
