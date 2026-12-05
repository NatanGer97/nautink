import { PLAN_LIMITS } from '@nautink/contracts/plan-proposal';
import { describe, expect, it } from 'vitest';

import {
  applyOperations,
  applyProposalOperations,
  PlanOperationError,
} from './apply-operations.ts';

import type { Plan, PlanItem } from '@nautink/contracts/plan';
import type { PlanOperation, ProposalOperation } from '@nautink/contracts/plan-proposal';

const NOTE: PlanItem = { kind: 'note', id: 'n1', tag: 'goal', text: 'Ship', source: null };
const DIAGRAM: PlanItem = {
  kind: 'diagram',
  id: 'd1',
  title: 'Flow',
  code: 'flowchart LR\n  a',
  diagramKind: 'target',
  file: 'flow.mmd',
};

function plan(items: PlanItem[] = [NOTE, DIAGRAM]): Plan {
  return {
    slug: 'p',
    meta: {
      title: 'P',
      source: 'idea',
      phases: ['brainstorm'],
      phase: 'brainstorm',
      status: 'draft',
      agent: 'claude',
    },
    items,
    layout: { frames: {}, items: {} },
  };
}

function errorOf(operations: PlanOperation[], items?: PlanItem[]): string {
  try {
    applyOperations(plan(items), operations);
  } catch (err) {
    expect(err).toBeInstanceOf(PlanOperationError);
    return (err as Error).message;
  }
  throw new Error('No error');
}

function add(item: Record<string, unknown>): PlanOperation {
  return { op: 'add', item: { kind: 'note', tag: 'idea', text: 'x', source: null, ...item } };
}

describe('applyOperations', () => {
  it('adds with the next free id, changes and removes, and keeps the checked operations', () => {
    const result = applyOperations(plan(), [
      add({}),
      add({ id: 'n-custom' }),
      { op: 'change', id: 'n1', set: { text: 'Ship it' } },
      { op: 'remove', id: 'd1' },
      { op: 'add', item: { kind: 'diagram', title: 'Flow', code: 'pie', diagramKind: 'current' } },
      { op: 'add', item: { kind: 'diagram', code: 'pie', diagramKind: 'target' } },
    ]);
    expect(result.plan.items.map((item: PlanItem) => item.id)).toEqual([
      'n1',
      'n2',
      'n-custom',
      'd1',
      'd2',
    ]);
    expect(result.operations[2]).toEqual({ op: 'change', item: { ...NOTE, text: 'Ship it' } });
    expect(result.operations[3]).toEqual({ op: 'remove', id: 'd1' });
    const files: string[] = result.plan.items.flatMap((item: PlanItem) =>
      item.kind === 'diagram' ? [item.file] : [],
    );
    expect(files).toEqual(['flow.mmd', 'diagram.mmd']);
    expect(
      applyOperations(plan(), [
        { op: 'add', item: { kind: 'diagram', title: 'Flow', code: 'pie', diagramKind: 'target' } },
      ]).plan.items[2],
    ).toMatchObject({ file: 'flow-2.mmd' });
    expect(
      applyOperations(plan(), [
        { op: 'add', item: { kind: 'diagram', title: '!!!', code: 'pie', diagramKind: 'target' } },
      ]).plan.items[2],
    ).toMatchObject({ file: 'diagram.mmd' });
  });

  it('names the operation that cannot apply', () => {
    expect(errorOf([add({ id: 'n1' })])).toBe('Operation 1: the id n1 is already used.');
    expect(errorOf([{ op: 'remove', id: 'n9' }])).toBe('Operation 1: there is no item n9.');
    expect(errorOf([{ op: 'change', id: 'n9', set: {} }])).toBe(
      'Operation 1: there is no item n9.',
    );
    expect(errorOf([{ op: 'change', id: 'd1', set: { file: 'x.mmd' } }])).toBe(
      'Operation 1: "file" cannot be changed.',
    );
    expect(errorOf([add({}), add({ tag: 'nope' })])).toMatch(/^Operation 2: "tag": /);
    expect(errorOf([{ op: 'add', item: { kind: 'note' } }])).toMatch(/^Operation 1: "tag": /);
  });

  it('holds proposals and plans to the limits', () => {
    const many: PlanOperation[] = Array.from({ length: PLAN_LIMITS.operations + 1 }, () => add({}));
    expect(() => applyOperations(plan(), many)).toThrow('A proposal holds at most 200 operations.');
    const full: PlanItem[] = Array.from(
      { length: PLAN_LIMITS.items },
      (...[, index]: [unknown, number]) => ({
        ...NOTE,
        id: `n${String(index + 1)}`,
      }),
    );
    expect(errorOf([add({})], full)).toBe('Operation 1: a plan holds at most 500 items.');
  });

  it('refuses text that would not read back from the files', () => {
    expect(errorOf([add({ text: 'two\nlines' })])).toMatch(/"text" must be one line/);
    expect(errorOf([add({ text: ' padded' })])).toMatch(/"text" must be one line/);
    expect(errorOf([add({ text: 'a Source: b' })])).toMatch(/no "Source:"/);
    expect(errorOf([add({ source: '../etc/passwd' })])).toBe(
      'Operation 1: "../etc/passwd" is not a repo path or an http(s) link.',
    );
    expect(errorOf([add({ source: '/abs' })])).toMatch(/not a repo path/);
    expect(errorOf([add({ source: '' })])).toMatch(/not a repo path/);
    expect(
      applyOperations(plan(), [add({ source: 'src/a.ts' }), add({ source: 'https://x.dev' })]).plan
        .items,
    ).toHaveLength(4);
    expect(
      errorOf([
        { op: 'add', item: { kind: 'question', text: 'Q?', choices: ['a,b'], answer: null } },
      ]),
    ).toBe('Operation 1: "a,b" holds a comma; list entries cannot.');
    expect(
      errorOf([
        {
          op: 'add',
          item: {
            kind: 'option',
            group: null,
            title: 'O',
            status: 'open',
            pros: [],
            cons: ['x\ny'],
          },
        },
      ]),
    ).toMatch(/"cons" must be one line/);
    expect(
      errorOf([{ op: 'add', item: { kind: 'section', heading: 'H', markdown: 'text\n## Sub' } }]),
    ).toMatch(/has a "#" or "##" heading \("## Sub"\)/);
    expect(
      applyOperations(plan(), [
        {
          op: 'add',
          item: { kind: 'section', heading: 'H', markdown: '### Sub\n```\n## in fence\n```' },
        },
      ]).plan.items,
    ).toHaveLength(3);
  });

  it('checks tasks and diagrams', () => {
    const task = (set: Record<string, unknown>): PlanOperation => ({
      op: 'add',
      item: {
        kind: 'task',
        key: 'T1',
        title: 'T',
        dependsOn: [],
        assignee: 'Codex',
        touches: [],
        acceptance: 'ok',
        ...set,
      },
    });
    expect(applyOperations(plan(), [task({})]).plan.items).toHaveLength(3);
    expect(errorOf([task({ key: 'X1' })])).toMatch(/task key "X1" must be T and a number/);
    expect(errorOf([task({ touches: ['a, b'] })])).toMatch(/holds a comma/);
    expect(errorOf([task({ assignee: 'Two\nlines' })])).toMatch(/"assignee" must be one line/);
    expect(applyOperations(plan(), [task({ assignee: null })]).plan.items).toHaveLength(3);
    const planDiagram: PlanItem = { ...DIAGRAM, file: 'plan.md' };
    expect(errorOf([{ op: 'change', id: 'd1', set: { code: 'pie\n```' } }], [planDiagram])).toBe(
      'Operation 1: the diagram code has a code fence line.',
    );
    expect(
      errorOf([
        { op: 'change', id: 'd1', set: { code: 'x'.repeat(PLAN_LIMITS.diagramBytes + 1) } },
      ]),
    ).toBe('Operation 1: the diagram is larger than 200 KB.');
    expect(
      errorOf([
        { op: 'change', id: 'n1', set: { text: 'é'.repeat(PLAN_LIMITS.itemTextBytes / 2) } },
      ]),
    ).toBe('Operation 1: the item holds more than 20 KB of text.');
    expect(
      applyOperations(plan(), [{ op: 'change', id: 'n1', set: { text: '😀 ok' } }]).plan.items[0],
    ).toMatchObject({ text: '😀 ok' });
    const titled = applyOperations(plan([planDiagram]), [
      { op: 'change', id: 'd1', set: { title: 'Ignored', code: '---\ntitle: Real\n---\npie' } },
      { op: 'add', item: { kind: 'diagram', title: 'New', code: 'pie', diagramKind: 'target' } },
    ]);
    expect(
      titled.plan.items.map((item: PlanItem) => (item.kind === 'diagram' ? item.title : '')),
    ).toEqual(['Real', 'new']);
    expect(
      applyOperations(plan([planDiagram]), [{ op: 'change', id: 'd1', set: { code: 'pie' } }]).plan
        .items[0],
    ).toMatchObject({ title: 'Diagram' });
  });
});

describe('applyProposalOperations', () => {
  it('gives a taken id a new one and skips items that are gone', () => {
    const operations: ProposalOperation[] = [
      { op: 'add', item: { ...NOTE, text: 'again' } },
      { op: 'add', item: { ...NOTE, id: 'n7' } },
      { op: 'change', item: { ...DIAGRAM, code: 'pie' } },
      { op: 'change', item: { ...NOTE, id: 'n9' } },
      { op: 'remove', id: 'n1' },
      { op: 'remove', id: 'n9' },
    ];
    const result = applyProposalOperations(plan(), operations);
    expect(result.touchedIds).toEqual(['n2', 'n7', 'd1', 'n1']);
    expect(result.plan.items.map((item: PlanItem) => item.id)).toEqual(['d1', 'n2', 'n7']);
    expect(result.plan.items[0]).toMatchObject({ code: 'pie' });
  });
});
