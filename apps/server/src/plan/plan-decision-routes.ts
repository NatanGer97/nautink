import { recordDecisionRequestSchema } from '@nautink/contracts/plan-agent';
import { PLANS_FOLDER } from '@nautink/contracts/plan-api';
import {
  adrFileName,
  adrLabel,
  decisionAdr,
  nextAdrNumber,
  renderAdr,
} from '@nautink/plan-core/adr';
import { applyOperations } from '@nautink/plan-core/apply-operations';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

import { bodyOf, slugOf } from './plan-route-kit.ts';
import { changePlan, readPlanWithFiles, writeNewProjectFile } from './plan-writes.ts';
import { resolveInsideFolder } from '../folder/folder-paths.ts';

import type { PlanHandler, PlanRouteOptions } from './plan-route-kit.ts';
import type { Plan } from '@nautink/contracts/plan';
import type { RecordDecisionRequest, RecordDecisionResponse } from '@nautink/contracts/plan-agent';
import type { AdrContent } from '@nautink/plan-core/adr';
import type { Request, Response } from 'express';

// Decisions (PRD-plan-canvas §7.4, ADR-005): the user records a chosen option as an ADR. It goes to
// the repo's ADR folder when the repo has one, else next to the plan, and the option points at it.

const REPO_ADR_FOLDER: string = 'docs/adr';
const TEMPLATE_FILE: string = '000-template.md';
const ADR_FILE: RegExp = /^\d{3,}-.*\.md$/;
const DATE_LENGTH: number = 10;

async function namesIn(root: string, folder: string): Promise<string[]> {
  try {
    return await readdir(await resolveInsideFolder(root, folder));
  } catch {
    return [];
  }
}

/** Where ADRs go: the repo's `docs/adr/` when it holds ADRs, else the plan's `decisions/`. */
async function adrFolder(root: string, slug: string): Promise<{ folder: string; names: string[] }> {
  const names: string[] = await namesIn(root, REPO_ADR_FOLDER);
  if (names.some((name: string) => ADR_FILE.test(name))) {
    return { folder: REPO_ADR_FOLDER, names };
  }
  const folder: string = `${PLANS_FOLDER}/${slug}/decisions`;
  return { folder, names: await namesIn(root, folder) };
}

async function templateIn(root: string, folder: string, names: string[]): Promise<string | null> {
  if (!names.includes(TEMPLATE_FILE)) {
    return null;
  }
  return readFile(await resolveInsideFolder(root, `${folder}/${TEMPLATE_FILE}`), 'utf8');
}

/** Writes the ADR for the option; returns where it went and its label. */
async function writeAdr(
  root: string,
  slug: string,
  optionId: string,
): Promise<RecordDecisionResponse> {
  const { read } = await readPlanWithFiles(root, slug);
  const { folder, names } = await adrFolder(root, slug);
  const content: AdrContent = decisionAdr(read.plan, optionId, {
    number: nextAdrNumber(names),
    date: new Date().toISOString().slice(0, DATE_LENGTH),
    planPath: path.posix.relative(folder, `${PLANS_FOLDER}/${slug}/plan.md`),
  });
  const adr: string = `${folder}/${adrFileName(content.number, content.title)}`;
  await writeNewProjectFile(root, adr, renderAdr(content, await templateIn(root, folder, names)));
  return { adr, label: adrLabel(content.number) };
}

/** The plan with the option chosen and pointing at its ADR. */
function chosen(plan: Plan, optionId: string, label: string): Plan {
  const set: { status: 'chosen'; decision: string } = { status: 'chosen', decision: label };
  return applyOperations(plan, [{ op: 'change', id: optionId, set }]).plan;
}

/** `POST /api/plans/<slug>/decisions`: record a chosen option as an ADR. */
export function decisionsHandler(options: PlanRouteOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const request: RecordDecisionRequest | null = bodyOf(req, res, recordDecisionRequestSchema);
    if (request === null) {
      return;
    }
    const root: string = options.projectFolder.require();
    const written: RecordDecisionResponse = await writeAdr(root, slugOf(req), request.optionId);
    await changePlan(root, slugOf(req), (plan: Plan) =>
      chosen(plan, request.optionId, written.label),
    );
    options.hub.activity.add(slugOf(req), {
      actor: 'You',
      kind: 'adr',
      text: `Recorded ${written.label}: ${written.adr}`,
    });
    res.json(written);
  };
}
