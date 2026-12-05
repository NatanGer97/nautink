import { planSlugSchema } from '@nautink/contracts/plan';

import { BRAINSTORM_FILE, readBrainstorm } from './brainstorm-markdown.ts';
import { PlanFormatError } from './errors.ts';
import { resolveIds } from './item-ids.ts';
import { LAYOUT_FILE, readLayout } from './layout.ts';
import { readMermaidFile } from './mermaid-file.ts';
import { OPTIONS_FILE, readOptions } from './options-markdown.ts';
import { PLAN_FILE, readPlanMarkdown } from './plan-markdown.ts';
import { checkTaskGraph } from './task-graph.ts';
import { readTasks, TASKS_FILE } from './tasks-markdown.ts';

import type { ResolvedIds } from './item-ids.ts';
import type { ReadLayout } from './layout.ts';
import type { ParsedFile, ParsedItem } from './parsed.ts';
import type { PlanMarkdown } from './plan-markdown.ts';
import type { ItemLocation, Plan, PlanProblem } from '@nautink/contracts/plan';

/** A plan read from its folder, with every problem found in its files. */
export interface PlanReadResult {
  plan: Plan;
  /** Where each item was read from, by id. */
  locations: Record<string, ItemLocation>;
  /** Ids given to items that had none in the files; they are written on the next write. */
  newIds: string[];
  problems: PlanProblem[];
}

/** The plan folder's files by path relative to the folder, such as `plan.md` or `architecture.mmd`. */
export type PlanFiles = ReadonlyMap<string, string>;

const MARKDOWN_READERS: readonly (readonly [string, (text: string) => ParsedFile])[] = [
  [BRAINSTORM_FILE, readBrainstorm],
  [OPTIONS_FILE, readOptions],
];

function isPlanDiagram(path: string): boolean {
  return !path.includes('/') && path.toLowerCase().endsWith('.mmd');
}

/** Every item file in reading order: brainstorm, options, diagrams by name, then tasks. */
function readItemFiles(files: PlanFiles): ParsedFile[] {
  const markdown: ParsedFile[] = MARKDOWN_READERS.flatMap(([path, read]) => {
    const text: string | undefined = files.get(path);
    return text === undefined ? [] : [read(text)];
  });
  const diagrams: ParsedFile[] = [...files]
    .filter(([path]) => isPlanDiagram(path))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, text]) => readMermaidFile(path, text));
  const tasks: string | undefined = files.get(TASKS_FILE);
  return [...markdown, ...diagrams, ...(tasks === undefined ? [] : [readTasks(tasks)])];
}

function requirePlanText(slug: string, files: PlanFiles): string {
  if (!planSlugSchema.safeParse(slug).success) {
    throw new PlanFormatError(
      PLAN_FILE,
      0,
      `"${slug}" is not a plan folder name. Use lowercase letters, digits and dashes.`,
    );
  }
  const text: string | undefined = files.get(PLAN_FILE);
  if (text === undefined) {
    throw new PlanFormatError(PLAN_FILE, 0, `The plan folder ${slug} has no plan.md.`);
  }
  return text;
}

/** Every parsed item, plan.md's first, and the problems the item files reported. */
function readAllItems(planItems: readonly ParsedItem[], files: PlanFiles): ParsedFile {
  const others: ParsedFile[] = readItemFiles(files);
  return {
    items: [...planItems, ...others.flatMap((file: ParsedFile) => file.items)],
    problems: others.flatMap((file: ParsedFile) => file.problems),
  };
}

/**
 * Reads a plan folder (ADR-005). Reading is tolerant: hand edits load and each problem is reported
 * with its file and line. Throws `PlanFormatError` only when `plan.md` is missing or its front matter
 * cannot be read, since there is no plan without it.
 */
export function readPlan(slug: string, files: PlanFiles): PlanReadResult {
  const planMarkdown: PlanMarkdown = readPlanMarkdown(requirePlanText(slug, files));
  const all: ParsedFile = readAllItems(planMarkdown.items, files);
  const ids: ResolvedIds = resolveIds(all.items);
  const layout: ReadLayout = readLayout(files.get(LAYOUT_FILE));
  return {
    plan: { slug, meta: planMarkdown.meta, items: ids.items, layout: layout.layout },
    locations: ids.locations,
    newIds: ids.newIds,
    problems: [...all.problems, ...ids.problems, ...checkTaskGraph(all.items), ...layout.problems],
  };
}

/** True when the plan has an error that stops Nautink from writing it. */
export function hasPlanErrors(result: PlanReadResult): boolean {
  return result.problems.some((problem: PlanProblem) => problem.severity === 'error');
}
