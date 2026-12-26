import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { applyOperations } from './apply-operations.ts';
import {
  HandoffError,
  PLAN_FILE_TEMPLATE,
  handoffGaps,
  issueBody,
  planFileText,
  taskOrder,
  taskPrompt,
} from './handoff.ts';
import { readPlan } from './read-plan.ts';

import type { Plan, PlanItem, TaskItem } from '@nautink/contracts/plan';

const FIXTURE: string = path.join(import.meta.dirname, '..', 'fixtures', 'team-workspaces');
const WHERE = {
  planFolder: 'docs/plan/team-workspaces/',
  fileFolder: 'docs/plans/',
  repoUrl: 'https://github.com/acme/app',
};

function fixturePlan(): Plan {
  const files = new Map<string, string>(
    readdirSync(FIXTURE).map((name: string) => [
      name,
      readFileSync(path.join(FIXTURE, name), 'utf8'),
    ]),
  );
  return readPlan('team-workspaces', files).plan;
}

function task(plan: Plan, key: string): TaskItem {
  const found: PlanItem | undefined = plan.items.find(
    (item: PlanItem) => item.kind === 'task' && item.key === key,
  );
  if (found?.kind !== 'task') {
    throw new Error(`No task ${key}`);
  }
  return found;
}

function withTasks(plan: Plan, tasks: Omit<TaskItem, 'kind' | 'id'>[]): Plan {
  const others: PlanItem[] = plan.items.filter((item: PlanItem) => item.kind !== 'task');
  return applyOperations(
    { ...plan, items: others },
    tasks.map((entry) => ({ op: 'add' as const, item: { kind: 'task', ...entry } })),
  ).plan;
}

const BLANK = { assignee: null, touches: [], acceptance: '' };

describe('handoff', () => {
  it('orders tasks by their dependencies, keeping plan order otherwise', () => {
    const plan: Plan = withTasks(fixturePlan(), [
      { key: 'T3', title: 'c', dependsOn: ['T2', 'T9'], ...BLANK },
      { key: 'T1', title: 'a', dependsOn: [], ...BLANK },
      { key: 'T2', title: 'b', dependsOn: ['T1'], ...BLANK },
    ]);
    expect(taskOrder(plan).map((entry: TaskItem) => entry.key)).toEqual(['T1', 'T2', 'T3']);
    const looped: Plan = withTasks(fixturePlan(), [
      { key: 'T1', title: 'a', dependsOn: ['T2'], ...BLANK },
      { key: 'T2', title: 'b', dependsOn: ['T1'], ...BLANK },
    ]);
    expect(() => taskOrder(looped)).toThrow(HandoffError);
  });

  it('lists open questions, choices with no option chosen, and a plan with no tasks', () => {
    const plan: Plan = fixturePlan();
    expect(handoffGaps(plan)).toEqual(['Open question: Invite teammates by email or by link?']);
    const open: Plan = applyOperations(plan, [
      { op: 'change', id: 'o1', set: { status: 'open' } },
      {
        op: 'add',
        item: { kind: 'option', group: null, title: 'Lone', status: 'open', pros: [], cons: [] },
      },
    ]).plan;
    const bare: Plan = { ...open, items: open.items.filter((item) => item.kind !== 'task') };
    expect(handoffGaps(bare)).toEqual([
      'Open question: Invite teammates by email or by link?',
      'No option chosen for Tenancy.',
      'No option chosen for the options.',
      'The plan has no tasks.',
    ]);
  });

  it('writes a prompt per task with the plan context, its diagrams and its acceptance', () => {
    const plan: Plan = fixturePlan();
    const prompt: string = taskPrompt(plan, task(plan, 'T2'), WHERE);
    expect(prompt.split('\n')[0]).toBe('# T2 · Workspace service');
    expect(prompt).toContain('read its plan.md first');
    expect(prompt).toContain('## Decision\n- A · Row-level tenancy (ADR-012)');
    expect(prompt).toContain('## Depends on\nT1');
    expect(prompt).toContain('### Architecture (architecture.mmd)\n```mermaid\n');
    expect(prompt).toContain("## Acceptance\na member of team A cannot read team B's diagrams");
    expect(prompt).toContain('git switch -c plan/team-workspaces-t2');
    const first: string = taskPrompt(plan, task(plan, 'T1'), WHERE);
    expect(first).toContain('Nothing: you can start now.');
    expect(first).not.toContain('## Diagrams');
  });

  it('falls back when the plan has no problem, decision or acceptance written', () => {
    const plan: Plan = withTasks(fixturePlan(), [
      { key: 'T1', title: 'a', dependsOn: [], ...BLANK },
    ]);
    const bare: Plan = {
      ...plan,
      items: plan.items.filter((item) => item.kind !== 'section' && item.kind !== 'option'),
    };
    const prompt: string = taskPrompt(bare, task(bare, 'T1'), WHERE);
    expect(prompt).toContain('See plan.md (source: https://acme.atlassian.net/browse/ACME-214).');
    expect(prompt).toContain('No decision recorded.');
    expect(prompt).toContain('## Files it touches\nNot listed.');
    expect(prompt).toContain('Not written yet: ask the user before you start.');
    const text: string = planFileText(bare, WHERE, null);
    expect(text).toContain('## Target\n\nTeam workspaces');
    expect(text).toContain('assignee anyone');
    expect(text).toContain('  - Files: not listed');
    expect(text).toContain('  - Acceptance: not written yet');
    expect(issueBody(bare, task(bare, 'T1'), { ...WHERE, issues: new Map() })).toContain(
      'Not written yet.',
    );
  });

  it("writes the plan file in Nautink's format, or in the repo's template", () => {
    const plan: Plan = fixturePlan();
    const text: string = planFileText(plan, WHERE, null);
    expect(text.startsWith('issue: none\n\n# Team workspaces\n')).toBe(true);
    expect(text).toContain('## Target\n\nRow-level tenancy.');
    expect(text).toContain('- [ ] **T1 — Add team_id to diagrams**');
    expect(text).toContain('  - Files: `migrations/`');
    expect(text).toContain('## Open questions\n\n- Invite teammates by email or by link?');
    expect(text).toContain('## Out of scope\n\nNothing noted.');
    expect(PLAN_FILE_TEMPLATE).toContain('{{tasks}}');
    expect(planFileText(plan, WHERE, '{{title}} from {{source}}')).toBe(
      'Team workspaces from https://acme.atlassian.net/browse/ACME-214',
    );
    expect(() => planFileText(plan, WHERE, '{{owner}}')).toThrow(
      'The plan file template uses {{owner}}; known fields: title, context',
    );
    const none: Plan = { ...plan, items: plan.items.filter((item) => item.kind !== 'task') };
    expect(planFileText(none, WHERE, '{{tasks}}')).toBe('No tasks yet.');
  });

  it('points the relative links in plan text at the same files from where the text lands', () => {
    const fixture: Plan = fixturePlan();
    const plan: Plan = withTasks(
      {
        ...fixture,
        items: fixture.items.map((item: PlanItem) =>
          item.kind === 'section' && item.heading.toLowerCase() === 'problem'
            ? { ...item, markdown: 'Read [the ADR](decisions/001-pick.md).' }
            : item,
        ),
      },
      [{ key: 'T1', title: 'a', dependsOn: [], ...BLANK, acceptance: 'Matches [spec](spec.md).' }],
    );
    const text: string = planFileText(plan, WHERE, null);
    expect(text).toContain('Read [the ADR](../plan/team-workspaces/decisions/001-pick.md).');
    expect(text).toContain('Acceptance: Matches [spec](../plan/team-workspaces/spec.md)');
    const prompt: string = taskPrompt(plan, task(plan, 'T1'), WHERE);
    expect(prompt).toContain('Read [the ADR](docs/plan/team-workspaces/decisions/001-pick.md).');
    expect(prompt).toContain('Matches [spec](docs/plan/team-workspaces/spec.md).');
    const body: string = issueBody(plan, task(plan, 'T1'), { ...WHERE, issues: new Map() });
    const blob: string = 'https://github.com/acme/app/blob/HEAD/docs/plan/team-workspaces';
    expect(body).toContain(`Read [the ADR](${blob}/decisions/001-pick.md).`);
    expect(body).toContain(`Matches [spec](${blob}/spec.md).`);
  });

  it('writes an issue body that links the issues of the tasks it depends on', () => {
    const plan: Plan = fixturePlan();
    const issues = new Map<string, string>([['T1', '#12']]);
    const body: string = issueBody(plan, task(plan, 'T2'), { ...WHERE, issues });
    expect(body.split('\n')[0]).toBe(
      'Task T2 of the plan **Team workspaces** (`docs/plan/team-workspaces/`).',
    );
    expect(body).toContain('## Depends on\n- [ ] #12 T1');
    expect(body).toContain('Assignee in the plan: Claude Code.');
    expect(issueBody(plan, task(plan, 'T1'), { ...WHERE, issues })).toContain(
      '## Depends on\nNothing.',
    );
  });
});
