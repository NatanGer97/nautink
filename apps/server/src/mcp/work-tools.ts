import { planPhaseSchema, planSlugSchema } from '@nautink/contracts/plan';
import { planRoute } from '@nautink/contracts/plan-agent';
import { z } from 'zod';

import { apiTool } from './tools.ts';

import type { PlanTool, ToolArgs, ToolDeps } from './tools.ts';

// The tools for working phase by phase (PRD-plan-canvas §7.2–7.3): move the plan to a phase, ask the
// user and wait for the answer, and report each step in the agent panel.

function slugOf(args: ToolArgs): string {
  return String(args.slug);
}

function phaseTool(deps: ToolDeps): PlanTool {
  return apiTool(
    deps,
    {
      name: 'set_phase',
      description:
        "Moves the plan to one of its phases (brainstorm, options, design, tasks, handoff) when that phase's work starts.",
      inputSchema: { slug: planSlugSchema, phase: planPhaseSchema },
    },
    {
      method: 'POST',
      route: (args: ToolArgs) => planRoute(slugOf(args), 'phase'),
      body: (args: ToolArgs) => ({ phase: args.phase }),
    },
  );
}

function askTool(deps: ToolDeps): PlanTool {
  const wait: string = String(deps.waitSeconds);
  return apiTool(
    deps,
    {
      name: 'ask_question',
      description: `Asks the user one question in the Nautink app, with choices when there are some. Waits up to ${wait} s for the answer, then answers "pending": call get_answer later. The answered question is kept in the plan.`,
      inputSchema: {
        slug: planSlugSchema,
        text: z.string(),
        choices: z.array(z.string()).default([]),
      },
    },
    {
      method: 'POST',
      route: (args: ToolArgs) => `${planRoute(slugOf(args), 'questions')}?wait=${wait}`,
      body: (args: ToolArgs, agent: string) => ({ agent, text: args.text, choices: args.choices }),
    },
  );
}

function answerTool(deps: ToolDeps): PlanTool {
  const wait: string = String(deps.waitSeconds);
  return apiTool(
    deps,
    {
      name: 'get_answer',
      description: `Reads a question you asked, waiting up to ${wait} s for the user's answer.`,
      inputSchema: { slug: planSlugSchema, id: z.string() },
    },
    {
      method: 'GET',
      route: (args: ToolArgs) =>
        `${planRoute(slugOf(args), 'questions', String(args.id))}?wait=${wait}`,
    },
  );
}

function stepTool(deps: ToolDeps): PlanTool {
  return apiTool(
    deps,
    {
      name: 'report_step',
      description:
        'Tells the user in one line what you did or are doing, in the agent panel of the app.',
      inputSchema: { slug: planSlugSchema, text: z.string() },
    },
    {
      method: 'POST',
      route: (args: ToolArgs) => planRoute(slugOf(args), 'steps'),
      body: (args: ToolArgs, agent: string) => ({ agent, text: args.text }),
    },
  );
}

function handoffTool(deps: ToolDeps): PlanTool {
  const wait: string = String(deps.waitSeconds);
  return apiTool(
    deps,
    {
      name: 'handoff',
      description: `Asks the user to hand the plan off in the Nautink app, where they check what is missing and choose where the tasks go: prompts for a coding agent, a plan file, or GitHub issues. Waits up to ${wait} s, then answers "pending": call get_handoff later. The result lists the files written, the issues made, and a prompt per task in dependency order: start the first one on a new branch.`,
      inputSchema: { slug: planSlugSchema },
    },
    {
      method: 'POST',
      route: (args: ToolArgs) => `${planRoute(slugOf(args), 'handoff-asks')}?wait=${wait}`,
    },
  );
}

function getHandoffTool(deps: ToolDeps): PlanTool {
  const wait: string = String(deps.waitSeconds);
  return apiTool(
    deps,
    {
      name: 'get_handoff',
      description: `Reads a handoff you asked for, waiting up to ${wait} s for the user.`,
      inputSchema: { slug: planSlugSchema, id: z.string() },
    },
    {
      method: 'GET',
      route: (args: ToolArgs) =>
        `${planRoute(slugOf(args), 'handoff-asks', String(args.id))}?wait=${wait}`,
    },
  );
}

/** The phase, question, step and handoff tools. */
export function workTools(deps: ToolDeps): PlanTool[] {
  return [
    phaseTool(deps),
    askTool(deps),
    answerTool(deps),
    stepTool(deps),
    handoffTool(deps),
    getHandoffTool(deps),
  ];
}
