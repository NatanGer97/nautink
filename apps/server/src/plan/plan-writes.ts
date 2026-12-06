import { PLANS_FOLDER } from '@nautink/contracts/plan-api';
import { readPlan } from '@nautink/plan-core/read-plan';
import { renderFrontMatter } from '@nautink/plan-core/render-items';
import { randomBytes } from 'node:crypto';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { readPlanFolder } from './plan-files.ts';
import { resolveInsideFolder } from '../folder/folder-paths.ts';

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
