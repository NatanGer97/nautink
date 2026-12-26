import { planSlugSchema } from '@nautink/contracts/plan';
import { PLANS_FOLDER } from '@nautink/contracts/plan-api';
import { readPlanMarkdown } from '@nautink/plan-core/plan-markdown';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';

import { MAX_PROJECT_FILE_BYTES } from '../folder/folder-files.ts';
import { ProjectPathError, resolveInsideFolder } from '../folder/folder-paths.ts';

import type { PlanListEntry } from '@nautink/contracts/plan-api';
import type { PlanMarkdown } from '@nautink/plan-core/plan-markdown';
import type { Dirent } from 'node:fs';

// The plan folders of a project (ADR-005): `docs/plan/<slug>/`, read through the same path checks as
// the project folder (ADR-004). Symlinks are never followed: they are not plain files or folders.

const PLAN_FILE: string = 'plan.md';
const PLAN_FILE_NAME: RegExp = /^(?:[^/]+\.(?:md|mmd)|\.layout\.json)$/i;

/** Thrown for a plan folder that is not there. */
export class PlanNotFoundError extends Error {
  override name: string = 'PlanNotFoundError';
}

function isMissing(err: unknown): boolean {
  return err instanceof Error && 'code' in err && (err.code === 'ENOENT' || err.code === 'ENOTDIR');
}

async function entriesOrNull(folder: string): Promise<Dirent[] | null> {
  try {
    return await readdir(folder, { withFileTypes: true });
  } catch (err) {
    if (isMissing(err)) {
      return null;
    }
    throw err;
  }
}

async function readSmallFile(file: string, name: string): Promise<string> {
  const size: number = (await stat(file)).size;
  if (size > MAX_PROJECT_FILE_BYTES) {
    throw new ProjectPathError(`${name} is larger than 2 MB, so the plan is not read.`);
  }
  return readFile(file, 'utf8');
}

function checkSlug(slug: string): void {
  if (!planSlugSchema.safeParse(slug).success) {
    throw new ProjectPathError(`"${slug}" is not a plan folder name.`);
  }
}

/** The files of one plan folder, by name: Markdown, `.mmd` and `.layout.json`, top level only. */
export async function readPlanFolder(root: string, slug: string): Promise<Map<string, string>> {
  checkSlug(slug);
  const folder: string = await resolveInsideFolder(root, `${PLANS_FOLDER}/${slug}`);
  const entries: Dirent[] | null = await entriesOrNull(folder);
  if (entries === null) {
    throw new PlanNotFoundError(`Plan not found: ${slug}`);
  }
  const names: string[] = entries
    .filter((entry: Dirent) => entry.isFile() && PLAN_FILE_NAME.test(entry.name))
    .map((entry: Dirent) => entry.name);
  const texts: string[] = await Promise.all(
    names.map(async (name: string) => readSmallFile(path.join(folder, name), name)),
  );
  return new Map(names.map((name: string, index: number) => [name, texts[index] ?? '']));
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function listEntry(folder: string, slug: string): Promise<PlanListEntry | null> {
  try {
    const text: string = await readSmallFile(path.join(folder, slug, PLAN_FILE), PLAN_FILE);
    const { meta }: PlanMarkdown = readPlanMarkdown(text);
    return { slug, title: meta.title, phase: meta.phase, status: meta.status, error: null };
  } catch (err) {
    return isMissing(err)
      ? null
      : { slug, title: null, phase: null, status: null, error: errorText(err) };
  }
}

/** The plans in `docs/plan/`, by slug. Folders with no `plan.md` are not plans and are left out. */
export async function listPlans(root: string): Promise<PlanListEntry[]> {
  const folder: string = await resolveInsideFolder(root, PLANS_FOLDER);
  const entries: Dirent[] = (await entriesOrNull(folder)) ?? [];
  const slugs: string[] = entries
    .filter((entry: Dirent) => entry.isDirectory() && planSlugSchema.safeParse(entry.name).success)
    .map((entry: Dirent) => entry.name)
    .sort();
  const listed: (PlanListEntry | null)[] = await Promise.all(
    slugs.map(async (slug: string) => listEntry(folder, slug)),
  );
  return listed.filter((entry: PlanListEntry | null): entry is PlanListEntry => entry !== null);
}
