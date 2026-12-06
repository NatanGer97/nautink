import { PLANS_FOLDER } from '@nautink/contracts/plan-api';
import { handoffRequestSchema } from '@nautink/contracts/plan-handoff';
import {
  handoffGaps,
  issueBody,
  planFileText,
  taskOrder,
  taskPrompt,
} from '@nautink/plan-core/handoff';
import { readFile } from 'node:fs/promises';

import { GitHubCliError, runGh } from './github-cli.ts';
import { readPlanFolder } from './plan-files.ts';
import { CONFLICT, actorOf, bodyOf, slugOf, waitMs } from './plan-route-kit.ts';
import {
  changePlan,
  projectFileExists,
  readPlanWithFiles,
  readWritablePlan,
  writeProjectFile,
} from './plan-writes.ts';
import { resolveInsideFolder } from '../folder/folder-paths.ts';
import { NOT_FOUND, sendError } from '../http/http-errors.ts';

import type { PlanHandler, PlanRouteOptions } from './plan-route-kit.ts';
import type { Plan, TaskItem } from '@nautink/contracts/plan';
import type {
  HandoffAsk,
  HandoffDestination,
  HandoffFile,
  HandoffIssue,
  HandoffPreview,
  HandoffRequest,
  HandoffResult,
  HandoffTask,
} from '@nautink/contracts/plan-handoff';
import type { IssueWhere } from '@nautink/plan-core/handoff';
import type { Request, Response } from 'express';

// Handoff (PRD-plan-canvas §7.5): the screen's checklist and tasks, then the handoff itself. It marks
// the plan handed off and sends the tasks to the chosen destination.

const PLAN_FILES_FOLDER: string = 'docs/plans';
const TEMPLATE_FILE: string = `${PLAN_FILES_FOLDER}/.nautink-template.md`;

function planFolder(slug: string): string {
  return `${PLANS_FOLDER}/${slug}/`;
}

function planFilePath(slug: string): string {
  return `${PLAN_FILES_FOLDER}/${slug}.md`;
}

function handoffTasks(plan: Plan): HandoffTask[] {
  const where: { planFolder: string } = { planFolder: planFolder(plan.slug) };
  return taskOrder(plan).map((task: TaskItem) => ({
    key: task.key,
    title: task.title,
    assignee: task.assignee,
    dependsOn: task.dependsOn,
    prompt: taskPrompt(plan, task, where),
  }));
}

async function checklist(root: string, slug: string, names: string[]): Promise<HandoffFile[]> {
  const saved: HandoffFile[] = names.sort().map((name: string) => ({
    path: `${planFolder(slug)}${name}`,
    action: name === 'plan.md' ? 'change' : 'saved',
    destination: null,
  }));
  const isThere: boolean = await projectFileExists(root, planFilePath(slug));
  return [
    ...saved,
    { path: planFilePath(slug), action: isThere ? 'replace' : 'create', destination: 'plan-file' },
  ];
}

/** `GET /api/plans/<slug>/handoff`: the tasks, what is missing, and the files on the checklist. */
export function previewHandler(options: PlanRouteOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const root: string = options.projectFolder.require();
    const { files, read } = await readPlanWithFiles(root, slugOf(req));
    const body: HandoffPreview = {
      tasks: handoffTasks(read.plan),
      gaps: handoffGaps(read.plan),
      files: await checklist(root, slugOf(req), [...files.keys()]),
    };
    res.json(body);
  };
}

async function readTemplate(root: string): Promise<string | null> {
  if (!(await projectFileExists(root, TEMPLATE_FILE))) {
    return null;
  }
  return readFile(await resolveInsideFolder(root, TEMPLATE_FILE), 'utf8');
}

/** Makes one issue per task, in dependency order, each linking the issues it depends on. */
async function createIssues(root: string, plan: Plan): Promise<HandoffIssue[]> {
  const repoUrl: string = (
    await runGh(['repo', 'view', '--json', 'url', '--jq', '.url'], root)
  ).trim();
  const made: Map<string, string> = new Map<string, string>();
  const issues: HandoffIssue[] = [];
  for (const task of taskOrder(plan)) {
    const where: IssueWhere = { planFolder: planFolder(plan.slug), repoUrl, issues: made };
    const body: string = issueBody(plan, task, where);
    const title: string = `${task.key} · ${task.title}`;
    const url: string = await createIssue(root, { title, body }, issues);
    made.set(task.key, `#${url.split('/').at(-1) ?? ''}`);
    issues.push({ key: task.key, url });
  }
  return issues;
}

async function createIssue(
  root: string,
  issue: { title: string; body: string },
  before: readonly HandoffIssue[],
): Promise<string> {
  try {
    const printed: string = await runGh(
      ['issue', 'create', '--title', issue.title, '--body', issue.body],
      root,
    );
    return printed.trim().split('\n').at(-1) ?? '';
  } catch (err) {
    const made: string = before.map((entry: HandoffIssue) => entry.url).join(', ');
    const note: string = made === '' ? '' : ` Already created: ${made}.`;
    throw new GitHubCliError(`${(err as Error).message}${note}`);
  }
}

interface Sent {
  files: string[];
  issues: HandoffIssue[];
}

async function send(root: string, plan: Plan, destination: HandoffDestination): Promise<Sent> {
  if (destination === 'plan-file') {
    const text: string = planFileText(
      plan,
      { planFolder: planFolder(plan.slug), fileFolder: `${PLAN_FILES_FOLDER}/` },
      await readTemplate(root),
    );
    await writeProjectFile(root, planFilePath(plan.slug), text);
    return { files: [planFilePath(plan.slug)], issues: [] };
  }
  if (destination === 'github') {
    return { files: [], issues: await createIssues(root, plan) };
  }
  return { files: [], issues: [] };
}

function gapsRefused(res: Response, gaps: readonly string[], request: HandoffRequest): boolean {
  if (gaps.length === 0 || request.isConfirmed) {
    return false;
  }
  sendError(res, CONFLICT, `Confirm the handoff first. Missing: ${gaps.join(' ')}`);
  return true;
}

function handedOff(plan: Plan): Plan {
  return { ...plan, meta: { ...plan.meta, status: 'handed-off' } };
}

/** Sends the tasks, marks the plan handed off, and tells the agents that asked for it. */
async function handOff(
  options: PlanRouteOptions,
  plan: Plan,
  destination: HandoffDestination,
): Promise<HandoffResult> {
  const root: string = options.projectFolder.require();
  const sent: Sent = await send(root, plan, destination);
  const after: Plan = await changePlan(root, plan.slug, handedOff);
  const result: HandoffResult = {
    destination,
    files: [`${planFolder(plan.slug)}plan.md`, ...sent.files],
    issues: sent.issues,
    tasks: handoffTasks(after),
  };
  const text: string = `Handed off: ${DESTINATION_NAMES[destination]}`;
  options.hub.activity.add(plan.slug, { actor: 'You', kind: 'handoff', text });
  options.hub.handoffs.handedOff(plan.slug, result);
  return result;
}

const DESTINATION_NAMES: Readonly<Record<HandoffDestination, string>> = {
  agent: 'prompts for a coding agent',
  'plan-file': 'a plan file',
  github: 'GitHub issues',
};

/** `POST /api/plans/<slug>/handoff`: hands the plan off, once the user confirmed what is missing. */
export function handoffHandler(options: PlanRouteOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const request: HandoffRequest | null = bodyOf(req, res, handoffRequestSchema);
    if (request === null) {
      return;
    }
    const root: string = options.projectFolder.require();
    const plan: Plan = (await readWritablePlan(root, slugOf(req))).read.plan;
    if (!gapsRefused(res, handoffGaps(plan), request)) {
      res.json(await handOff(options, plan, request.destination));
    }
  };
}

/** `POST /api/plans/<slug>/handoff-asks?wait=<seconds>`: the agent asks the user to hand off. */
export function askHandoffHandler(options: PlanRouteOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const wait: number = waitMs(req);
    await readPlanFolder(options.projectFolder.require(), slugOf(req));
    const ask: HandoffAsk = options.hub.handoffs.ask(slugOf(req), actorOf(res));
    options.hub.activity.add(ask.slug, {
      actor: actorOf(res),
      kind: 'handoff',
      text: 'Asked you to hand the plan off',
    });
    res.json(await options.hub.handoffs.wait(ask.id, wait));
  };
}

/** `GET /api/plans/<slug>/handoff-asks/<id>?wait=<seconds>`: the agent comes back for the result. */
export function getHandoffAskHandler(options: PlanRouteOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const wait: number = waitMs(req);
    const ask: HandoffAsk | null = options.hub.handoffs.get(slugOf(req), String(req.params.id));
    if (ask === null) {
      sendError(res, NOT_FOUND, `No handoff request ${String(req.params.id)} for this plan.`);
      return;
    }
    res.json(await options.hub.handoffs.wait(ask.id, wait));
  };
}
