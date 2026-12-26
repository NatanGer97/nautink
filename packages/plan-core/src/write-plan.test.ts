import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { applyOperations } from './apply-operations.ts';
import { readPlan } from './read-plan.ts';
import { writePlanChanges } from './write-plan.ts';

import type { PlanReadResult } from './read-plan.ts';
import type { PlanFileChanges } from './write-plan.ts';
import type { Plan, PlanItem } from '@nautink/contracts/plan';
import type { PlanOperation } from '@nautink/contracts/plan-proposal';

const FIXTURE: string = path.join(import.meta.dirname, '..', 'fixtures', 'team-workspaces');

function fixtureFiles(): Map<string, string> {
  return new Map(
    readdirSync(FIXTURE).map((name: string) => [
      name,
      readFileSync(path.join(FIXTURE, name), 'utf8'),
    ]),
  );
}

/** The files after the changes, as the server would leave them. */
function written(
  files: ReadonlyMap<string, string>,
  changes: PlanFileChanges,
): Map<string, string> {
  const next = new Map<string, string>(files);
  for (const [file, text] of changes) {
    if (text === null) {
      next.delete(file);
    } else {
      next.set(file, text);
    }
  }
  return next;
}

interface RoundTrip {
  after: Plan;
  changes: PlanFileChanges;
  files: Map<string, string>;
  reread: PlanReadResult;
}

function roundTrip(
  operations: PlanOperation[],
  files: Map<string, string> = fixtureFiles(),
): RoundTrip {
  const read: PlanReadResult = readPlan('team-workspaces', files);
  const after: Plan = applyOperations(read.plan, operations).plan;
  const changes: PlanFileChanges = writePlanChanges(files, read, after);
  const next: Map<string, string> = written(files, changes);
  return { after, changes, files: next, reread: readPlan('team-workspaces', next) };
}

function sorted(items: readonly PlanItem[]): PlanItem[] {
  return [...items].sort((a: PlanItem, b: PlanItem) => a.id.localeCompare(b.id));
}

function expectSamePlan(trip: RoundTrip): void {
  expect(sorted(trip.reread.plan.items)).toEqual(sorted(trip.after.items));
  expect(trip.reread.plan.meta).toEqual(trip.after.meta);
  expect(trip.reread.newIds).toEqual([]);
}

describe('writePlanChanges', () => {
  it('only writes the id of a hand-written item when nothing else changed', () => {
    const trip: RoundTrip = roundTrip([]);
    expect([...trip.changes.keys()]).toEqual(['brainstorm.md']);
    expect(trip.files.get('brainstorm.md')).toContain(
      '- A finding written by hand <!-- nautink:item n2 -->',
    );
    expectSamePlan(trip);
  });

  it('rewrites changed items of every kind in place and keeps hand-written text', () => {
    const trip: RoundTrip = roundTrip([
      { op: 'change', id: 'n1', set: { text: 'Teams own everything', source: 'src/teams.ts' } },
      { op: 'change', id: 'q1', set: { answer: 'link' } },
      { op: 'change', id: 'o2', set: { status: 'open', pros: ['isolation'], cons: [] } },
      {
        op: 'change',
        id: 't2',
        set: { assignee: null, touches: [], acceptance: '', dependsOn: [] },
      },
      { op: 'change', id: 's-problem', set: { markdown: 'Copies rows.\n\n### Why\nIt is old.' } },
      { op: 'change', id: 'd3', set: { code: 'flowchart TB\n  a --> b' } },
      { op: 'change', id: 'd2', set: { code: 'flowchart LR\n  x --> y', diagramKind: 'target' } },
    ]);
    expectSamePlan(trip);
    const plan: string = trip.files.get('plan.md') ?? '';
    expect(plan).toContain('## Notes\n\nKept as written: this heading has no id.');
    expect(plan).toContain('## Decision <!-- nautink:item s-decision -->\nRow-level tenancy.');
    expect(trip.files.get('current-sharing.mmd')).toBe(
      '%% nautink:item d2\nflowchart LR\n  x --> y\n',
    );
    expect(trip.files.get('tasks.md')).toContain('- Assignee:\n- Touches:\n- Acceptance:\n');
  });

  it('removes items and the blank lines after them, and deletes a diagram file', () => {
    const trip: RoundTrip = roundTrip([
      { op: 'remove', id: 'n5' },
      { op: 'remove', id: 'o1' },
      { op: 'remove', id: 't2' },
      { op: 'remove', id: 'd1' },
      { op: 'remove', id: 'd3' },
      { op: 'remove', id: 's-decision' },
    ]);
    expectSamePlan(trip);
    expect(trip.changes.get('architecture.mmd')).toBeNull();
    expect(trip.files.get('options.md')).toBe(
      '# Tenancy\n\n## B · Schema per team <!-- nautink:item o2 -->\nStatus: rejected\n- Pro: strong isolation\n- Con: migrations run once per team\n',
    );
    expect(trip.files.get('plan.md')).not.toContain('```mermaid');
  });

  it('adds new items to their group, making headings, files and diagram files as needed', () => {
    const trip: RoundTrip = roundTrip([
      { op: 'add', item: { kind: 'note', tag: 'goal', text: 'Share by default', source: null } },
      { op: 'add', item: { kind: 'note', tag: 'risk', text: 'Leaks', source: 'https://x.dev/a' } },
      { op: 'add', item: { kind: 'note', tag: 'risk', text: 'Cost', source: null } },
      {
        op: 'add',
        item: { kind: 'question', text: 'Who pays?', choices: ['team', 'org'], answer: null },
      },
      { op: 'add', item: optionDraft('Tenancy', 'C · Database per team') },
      { op: 'add', item: optionDraft('Hosting', 'Cloud') },
      { op: 'add', item: optionDraft(null, 'Do nothing') },
      { op: 'add', item: taskDraft('T3') },
      { op: 'add', item: { kind: 'section', heading: 'Out of scope', markdown: 'Billing.' } },
      {
        op: 'add',
        item: {
          kind: 'diagram',
          title: 'Data model',
          code: 'erDiagram\n  A ||--o{ B : has',
          diagramKind: 'target',
        },
      },
    ]);
    expect(trip.files.get('data-model.mmd')).toBe(
      '%% nautink:item d4\nerDiagram\n  A ||--o{ B : has\n',
    );
    const brainstorm: string = trip.files.get('brainstorm.md') ?? '';
    expect(brainstorm).toContain(
      '- Teams own diagrams together <!-- nautink:item n1 -->\n- Share by default',
    );
    expect(brainstorm).toMatch(
      /## Risks\n\n- Leaks Source: `https:\/\/x\.dev\/a` <!-- nautink:item n4 -->\n- Cost/,
    );
    const options: string = trip.files.get('options.md') ?? '';
    expect(
      options.startsWith(
        '## Do nothing <!-- nautink:item o5 -->\nStatus: open\n- Pro: cheap\n\n# Tenancy\n',
      ),
    ).toBe(true);
    expect(options).toContain(
      '# Hosting\n\n## Cloud <!-- nautink:item o4 -->\nStatus: open\n- Pro: cheap\n- Con: slow',
    );
    expect(options.indexOf('C · Database per team')).toBeLessThan(options.indexOf('# Hosting'));
    expect(trip.files.get('plan.md')).toMatch(
      /```\n\n## Out of scope <!-- nautink:item s1 -->\nBilling\.\n$/,
    );
    expect(sorted(trip.reread.plan.items).map((item: PlanItem) => item.id)).toEqual(
      sorted(trip.after.items).map((item: PlanItem) => item.id),
    );
    expect(trip.reread.plan.items.find((item: PlanItem) => item.id === 'd4')).toMatchObject({
      title: 'data-model',
    });
  });

  it('creates missing files and rewrites the front matter when the plan moves on', () => {
    const files = new Map<string, string>([['plan.md', planOnly()]]);
    const read: PlanReadResult = readPlan('team-workspaces', files);
    const after: Plan = {
      ...applyOperations(read.plan, [
        { op: 'add', item: { kind: 'note', tag: 'idea', text: 'Try it', source: null } },
        { op: 'add', item: optionDraft(null, 'Only option') },
        { op: 'add', item: taskDraft('T1') },
      ]).plan,
      meta: { ...read.plan.meta, phase: 'tasks', status: 'ready' },
    };
    const next: Map<string, string> = written(files, writePlanChanges(files, read, after));
    expect(next.get('brainstorm.md')).toBe('## Ideas\n\n- Try it <!-- nautink:item n1 -->\n');
    expect(next.get('options.md')).toBe(
      '## Only option <!-- nautink:item o1 -->\nStatus: open\n- Pro: cheap\n',
    );
    expect(next.get('plan.md')).toBe(
      '---\nnautink: plan/1\ntitle: Small\nsource: idea\nphases: [brainstorm, tasks]\nphase: tasks\nstatus: ready\nagent: codex\n---\n\n# Small\n',
    );
    expect(readPlan('team-workspaces', next).plan.items).toHaveLength(3);
  });

  it('replaces an unclosed Mermaid block to the end of plan.md', () => {
    const files = new Map<string, string>([
      [
        'plan.md',
        `${planOnly()}\n<!-- nautink:item d1 -->\n\`\`\`mermaid\nflowchart LR\n  a --> b`,
      ],
    ]);
    const trip: RoundTrip = roundTrip(
      [{ op: 'change', id: 'd1', set: { code: 'flowchart LR\n  c' } }],
      files,
    );
    expect(trip.files.get('plan.md')).toMatch(
      /<!-- nautink:item d1 -->\n```mermaid\nflowchart LR\n {2}c\n```\n$/,
    );
  });
});

function optionDraft(
  group: string | null,
  title: string,
): PlanOperation & { op: 'add' } extends { item: infer I } ? I : never {
  return {
    kind: 'option',
    group,
    title,
    status: 'open',
    pros: ['cheap'],
    cons: group === 'Hosting' ? ['slow'] : [],
  };
}

function taskDraft(
  key: string,
): PlanOperation & { op: 'add' } extends { item: infer I } ? I : never {
  return {
    kind: 'task',
    key,
    title: 'Ship it',
    dependsOn: [],
    assignee: 'Claude Code',
    touches: ['src/a.ts'],
    acceptance: 'It ships',
  };
}

function planOnly(): string {
  return '---\nnautink: plan/1\ntitle: Small\nsource: idea\nphases: [brainstorm, tasks]\nphase: brainstorm\nstatus: draft\nagent: codex\n---\n\n# Small\n';
}
