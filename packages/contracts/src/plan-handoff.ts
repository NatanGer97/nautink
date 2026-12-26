import { z } from 'zod';

// Handing a plan off (PRD-plan-canvas §7.5): what the handoff screen shows first, what the user
// sends, and what was written and created.

/** Where the tasks go: prompts for a coding agent, a plan file, or GitHub issues. */
export type HandoffDestination = 'agent' | 'plan-file' | 'github';

export const handoffDestinationSchema: z.ZodType<HandoffDestination> = z.enum([
  'agent',
  'plan-file',
  'github',
]);

/** A task as the handoff screen lists it, in dependency order, with its coding-agent prompt. */
export interface HandoffTask {
  key: string;
  title: string;
  assignee: string | null;
  dependsOn: string[];
  prompt: string;
}

export const handoffTaskSchema: z.ZodType<HandoffTask> = z.object({
  key: z.string(),
  title: z.string(),
  assignee: z.string().nullable(),
  dependsOn: z.array(z.string()),
  prompt: z.string(),
});

/**
 * A file on the checklist: `saved` is already in the repo, `change` is rewritten, `create` and
 * `replace` are written for one destination.
 */
export interface HandoffFile {
  path: string;
  action: 'saved' | 'change' | 'create' | 'replace';
  destination: HandoffDestination | null;
}

export const handoffFileSchema: z.ZodType<HandoffFile> = z.object({
  path: z.string(),
  action: z.enum(['saved', 'change', 'create', 'replace']),
  destination: handoffDestinationSchema.nullable(),
});

/** `GET /api/plans/<slug>/handoff`. */
export interface HandoffPreview {
  tasks: HandoffTask[];
  /** What is missing: open questions, choices with nothing chosen, no tasks. */
  gaps: string[];
  files: HandoffFile[];
}

export const handoffPreviewSchema: z.ZodType<HandoffPreview> = z.object({
  tasks: z.array(handoffTaskSchema),
  gaps: z.array(z.string()),
  files: z.array(handoffFileSchema),
});

/** `POST /api/plans/<slug>/handoff`. With gaps, the user must confirm. */
export interface HandoffRequest {
  destination: HandoffDestination;
  isConfirmed: boolean;
}

export const handoffRequestSchema: z.ZodType<HandoffRequest> = z.object({
  destination: handoffDestinationSchema,
  isConfirmed: z.boolean().default(false),
});

/** A GitHub issue made for a task. */
export interface HandoffIssue {
  key: string;
  url: string;
}

/** What the handoff wrote and made. */
export interface HandoffResult {
  destination: HandoffDestination;
  /** Files written, relative to the repo. */
  files: string[];
  issues: HandoffIssue[];
  tasks: HandoffTask[];
}

export const handoffResultSchema: z.ZodType<HandoffResult> = z.object({
  destination: handoffDestinationSchema,
  files: z.array(z.string()),
  issues: z.array(z.object({ key: z.string(), url: z.string() })),
  tasks: z.array(handoffTaskSchema),
});

/** An agent's request that the user hands the plan off; it settles when they do. */
export interface HandoffAsk {
  id: string;
  slug: string;
  status: 'pending' | 'done';
  result: HandoffResult | null;
}

export const handoffAskSchema: z.ZodType<HandoffAsk> = z.object({
  id: z.string(),
  slug: z.string(),
  status: z.enum(['pending', 'done']),
  result: handoffResultSchema.nullable(),
});
