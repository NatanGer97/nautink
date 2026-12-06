import { PLANS_FOLDER } from '@nautink/contracts/plan-api';
import { hasPlanErrors, readPlan } from '@nautink/plan-core/read-plan';
import { renderFrontMatter } from '@nautink/plan-core/render-items';
import { writePlanChanges } from '@nautink/plan-core/write-plan';
import { randomBytes } from 'node:crypto';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { readPlanFolder } from './plan-files.ts';
import { resolveInsideFolder } from '../folder/folder-paths.ts';

import type { Plan, PlanProblem } from '@nautink/contracts/plan';
import type { CreatePlanRequest } from '@nautink/contracts/plan-events';
import type { PlanReadResult } from '@nautink/plan-core/read-plan';
import type { PlanFileChanges } from '@nautink/plan-core/write-plan';

// Plan writes (ADR-006): only inside `docs/plan/<slug>/` of the project folder, each path checked by
// the folder layer (ADR-004), each file written through a temporary file and a rename.

const TEMP_NAME_BYTES: number = 6;

/** Thrown when a plan folder to create is already there. */
export class PlanExistsError extends Error {
  override name: string = 'PlanExistsError';
}

async function writeAtomically(absolute: string, text: string): Promise<void> {
  await mkdir(path.dirname(absolute), { recursive: true });
  const temporary: string = `${absolute}.${randomBytes(TEMP_NAME_BYTES).toString('hex')}.tmp`;
  await writeFile(temporary, text, 'utf8');
  await rename(temporary, absolute);
}

/** Writes and deletes the plan's changed files. */
export async function writePlanFolder(
  root: string,
  slug: string,
  changes: PlanFileChanges,
): Promise<void> {
  for (const [file, text] of changes) {
    const absolute: string = await resolveInsideFolder(root, `${PLANS_FOLDER}/${slug}/${file}`);
    if (text === null) {
      await rm(absolute, { force: true });
    } else {
      await writeAtomically(absolute, text);
    }
  }
}

async function exists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

/** Starts a plan folder with its `plan.md`. Throws `PlanExistsError` when the folder is there. */
export async function createPlanFolder(root: string, request: CreatePlanRequest): Promise<void> {
  const folder: string = await resolveInsideFolder(root, `${PLANS_FOLDER}/${request.slug}`);
  if (await exists(folder)) {
    throw new PlanExistsError(`A plan named ${request.slug} is already there.`);
  }
  const meta: string[] = renderFrontMatter({
    title: request.title,
    source: request.source,
    phases: request.phases,
    phase: request.phases[0] ?? 'brainstorm',
    status: 'draft',
    agent: request.agent,
  });
  await writeAtomically(path.join(folder, 'plan.md'), `${meta.join('\n')}\n\n# ${request.title}\n`);
}

/** The plan folder's files and the plan read from them. */
export async function readPlanWithFiles(
  root: string,
  slug: string,
): Promise<{ files: Map<string, string>; read: PlanReadResult }> {
  const files: Map<string, string> = await readPlanFolder(root, slug);
  return { files, read: readPlan(slug, files) };
}

/** Thrown when a plan cannot be written because its files have errors. */
export class PlanHasErrorsError extends Error {
  override name: string = 'PlanHasErrorsError';
}

function firstError(read: PlanReadResult): string {
  const problem: PlanProblem | undefined = read.problems.find(
    (entry: PlanProblem) => entry.severity === 'error',
  );
  return problem === undefined
    ? ''
    : ` ${problem.file}:${String(problem.line)}: ${problem.message}`;
}

/**
 * Reads the plan as it is on disk now, changes it, and writes the files that changed. Throws
 * `PlanHasErrorsError` when the plan's files have errors, so Nautink never writes over them.
 */
/** The plan as it is on disk now. Throws `PlanHasErrorsError` when its files have errors. */
export async function readWritablePlan(
  root: string,
  slug: string,
): Promise<{ files: Map<string, string>; read: PlanReadResult }> {
  const { files, read } = await readPlanWithFiles(root, slug);
  if (hasPlanErrors(read)) {
    throw new PlanHasErrorsError(`Fix the errors in the plan's files first.${firstError(read)}`);
  }
  return { files, read };
}

export async function changePlan(
  root: string,
  slug: string,
  change: (plan: Plan) => Plan,
): Promise<Plan> {
  const { files, read } = await readWritablePlan(root, slug);
  const after: Plan = change(read.plan);
  await writePlanFolder(root, slug, writePlanChanges(files, read, after));
  return after;
}

/**
 * Writes a new file at `relativePath` inside the project folder (ADR-004), such as an ADR. Throws
 * `PlanExistsError` when a file is already there, so Nautink never writes over one.
 */
export async function writeNewProjectFile(
  root: string,
  relativePath: string,
  text: string,
): Promise<void> {
  const absolute: string = await resolveInsideFolder(root, relativePath);
  if (await exists(absolute)) {
    throw new PlanExistsError(`${relativePath} is already there.`);
  }
  await writeAtomically(absolute, text);
}

/** Whether a file is at `relativePath` inside the project folder. */
export async function projectFileExists(root: string, relativePath: string): Promise<boolean> {
  return exists(await resolveInsideFolder(root, relativePath));
}

/** Writes a file at `relativePath` inside the project folder (ADR-004), replacing what is there. */
export async function writeProjectFile(
  root: string,
  relativePath: string,
  text: string,
): Promise<void> {
  await writeAtomically(await resolveInsideFolder(root, relativePath), text);
}
