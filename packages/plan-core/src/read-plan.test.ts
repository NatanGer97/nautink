import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { PlanFormatError } from './errors.ts';
import { readLayout, writeLayout } from './layout.ts';
import { hasPlanErrors, readPlan } from './read-plan.ts';

import type { PlanReadResult } from './read-plan.ts';
import type { PlanItem } from '@nautink/contracts/plan';

const FIXTURE: string = path.join(import.meta.dirname, '..', 'fixtures', 'team-workspaces');

function fixtureFiles(): Map<string, string> {
  return new Map(
    readdirSync(FIXTURE).map((name: string) => [
      name,
      readFileSync(path.join(FIXTURE, name), 'utf8'),
    ]),
  );
}

function byId(result: PlanReadResult, id: string): PlanItem | undefined {
  return result.plan.items.find((item: PlanItem) => item.id === id);
}

describe('readPlan on a hand-written plan folder', () => {
  const result: PlanReadResult = readPlan('team-workspaces', fixtureFiles());

  it('reads the front matter', () => {
    expect(result.plan.meta).toEqual({
      title: 'Team workspaces',
      source: 'https://acme.atlassian.net/browse/ACME-214',
      phases: ['brainstorm', 'options', 'design', 'tasks', 'handoff'],
      phase: 'design',
      status: 'draft',
      agent: 'claude',
    });
  });

  it('reads every item in file order, with its id', () => {
    expect(result.plan.items.map((item: PlanItem) => item.id)).toEqual([
      's-problem',
      's-decision',
      'd3',
      'n1',
      'n5',
      'n2',
      'q1',
      'q2',
      'o1',
      'o2',
      'd1',
      'd2',
      't1',
      't2',
    ]);
  });

  it('reads each kind’s fields', () => {
    expect(byId(result, 's-problem')).toEqual({
      kind: 'section',
      id: 's-problem',
      heading: 'Problem',
      markdown: 'Teams share diagrams through `shared_links`, which copies rows.',
    });
    expect(byId(result, 'n5')).toMatchObject({ tag: 'finding', source: 'src/links/share.ts' });
    expect(byId(result, 'q1')).toMatchObject({ choices: ['email', 'link', 'both'], answer: null });
    expect(byId(result, 'q2')).toMatchObject({
      text: 'Keep Postgres?',
      answer: 'yes, stay on Postgres 16',
    });
    expect(byId(result, 'o1')).toEqual({
      kind: 'option',
      id: 'o1',
      group: 'Tenancy',
      title: 'A · Row-level tenancy',
      status: 'chosen',
      decision: 'ADR-012',
      pros: ['one schema, cheap to run'],
      cons: ['every query needs `team_id`'],
    });
    expect(byId(result, 'd1')).toMatchObject({
      title: 'Architecture',
      diagramKind: 'target',
      file: 'architecture.mmd',
    });
    expect(byId(result, 'd2')).toMatchObject({ title: 'current-sharing', diagramKind: 'current' });
    expect(byId(result, 'd3')).toMatchObject({
      code: 'flowchart LR\n  user --> team',
      file: 'plan.md',
    });
    expect(byId(result, 't2')).toEqual({
      kind: 'task',
      id: 't2',
      key: 'T2',
      title: 'Workspace service',
      dependsOn: ['T1'],
      assignee: 'Claude Code',
      touches: ['architecture.mmd', 'src/workspaces/'],
      acceptance: "a member of team A cannot read team B's diagrams (e2e test)",
    });
    expect(byId(result, 't1')).toMatchObject({
      dependsOn: [],
      acceptance: 'every diagram row has a team_id',
    });
  });

  it('gives the hand-written note a new id and says so, with no errors', () => {
    expect(result.newIds).toEqual(['n2']);
    expect(result.locations.n2).toEqual({ file: 'brainstorm.md', line: 6 });
    expect(result.problems).toEqual([
      {
        severity: 'warning',
        file: 'brainstorm.md',
        line: 6,
        message: 'New item: it gets the id n2 on the next write.',
      },
    ]);
    expect(hasPlanErrors(result)).toBe(false);
  });

  it('writes the layout back byte for byte', () => {
    const text: string = readFileSync(path.join(FIXTURE, '.layout.json'), 'utf8');
    const ids = new Set<string>(result.plan.items.map((item: PlanItem) => item.id));
    expect(writeLayout(readLayout(text).layout, ids)).toBe(text);
  });
});

describe('readPlan problems', () => {
  const PLAN: string =
    '---\nnautink: plan/1\ntitle: T\nsource: idea\nphases: [tasks]\nphase: tasks\nstatus: draft\nagent: codex\n---\n';

  it('needs a valid slug and a plan.md', () => {
    expect(() => readPlan('Bad Slug', new Map([['plan.md', PLAN]]))).toThrow(PlanFormatError);
    expect(() => readPlan('a', new Map())).toThrow('The plan folder a has no plan.md.');
  });

  it('reads a plan with only plan.md', () => {
    const result: PlanReadResult = readPlan('a', new Map([['plan.md', PLAN]]));
    expect(result.plan.items).toEqual([]);
    expect(result.plan.layout).toEqual({ frames: {}, items: {} });
    expect(result.problems).toEqual([]);
  });

  it('reports repeated ids and task cycles as errors', () => {
    const tasks: string =
      '## T1 · A <!-- nautink:item t1 -->\n- Depends on: T2\n\n## T2 · B <!-- nautink:item t1 -->\n- Depends on: T1\n';
    const result: PlanReadResult = readPlan(
      'a',
      new Map([
        ['plan.md', PLAN],
        ['tasks.md', tasks],
      ]),
    );
    expect(result.plan.items.map((item: PlanItem) => item.id)).toEqual(['t1', 't2']);
    expect(result.problems.map((problem) => problem.message)).toEqual([
      'The id t1 is used twice: tasks.md:1 and tasks.md:4. Give one of them another id; Nautink will not write this plan until then.',
      'The tasks depend on each other in a circle: T1 → T2 → T1.',
    ]);
    expect(hasPlanErrors(result)).toBe(true);
  });

  it('only reads .mmd files at the top of the plan folder', () => {
    const files = new Map<string, string>([
      ['plan.md', PLAN],
      ['notes/old.mmd', 'pie'],
      ['flow.MMD', 'flowchart'],
    ]);
    expect(readPlan('a', files).plan.items.map((item: PlanItem) => item.kind)).toEqual(['diagram']);
  });
});
