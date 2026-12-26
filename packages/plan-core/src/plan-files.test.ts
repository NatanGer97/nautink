import { describe, expect, it } from 'vitest';

import { readBrainstorm } from './brainstorm-markdown.ts';
import { PlanFormatError } from './errors.ts';
import { readFrontMatter } from './front-matter.ts';
import { mermaidIdLine, splitIdComment, wholeLineId } from './id-comment.ts';
import { nextFreeId, resolveIds } from './item-ids.ts';
import { readLayout, writeLayout } from './layout.ts';
import { blockCode, headingLevel, scanLines } from './lines.ts';
import { readMermaidFile } from './mermaid-file.ts';
import { mermaidTitle } from './mermaid-title.ts';
import { readOptions } from './options-markdown.ts';
import { group, unquoteCode } from './parsed.ts';
import { readPlanMarkdown } from './plan-markdown.ts';
import { renderFrontMatter } from './render-items.ts';
import { checkTaskGraph } from './task-graph.ts';
import { readTasks } from './tasks-markdown.ts';

import type { ParsedItem } from './parsed.ts';
import type { PlanMeta } from '@nautink/contracts/plan';

const FRONT: string[] = [
  '---',
  'nautink: plan/1',
  'title: "Quoted title"',
  "source: 'idea'",
  '# a comment',
  '',
  'phases: [brainstorm, tasks]',
  'phase: tasks',
  'status: ready',
  'agent: codex',
  'extra: kept but not modelled',
  '---',
];

function front(change: (lines: string[]) => string[]): string[] {
  return change([...FRONT]);
}

describe('front matter', () => {
  it('reads quoted values, lists, comments and blank lines', () => {
    const result = readFrontMatter(FRONT);
    expect(result.meta).toMatchObject({
      title: 'Quoted title',
      source: 'idea',
      phases: ['brainstorm', 'tasks'],
    });
    expect(result.bodyStart).toBe(FRONT.length);
  });

  it('throws a clear error for each broken form', () => {
    const cases: [string[], string][] = [
      [['# no front matter'], 'must start with front matter'],
      [['---', 'nautink: plan/1'], 'no closing "---"'],
      [front((lines) => lines.toSpliced(2, 0, 'not an entry')), 'plan.md:3: Expected "key: value"'],
      [front((lines) => lines.toSpliced(2, 0, 'title: again')), '"title" is set twice'],
      [front((lines) => lines.toSpliced(1, 1)), 'has no "nautink: plan/1"'],
      [front((lines) => lines.toSpliced(1, 1, 'nautink: plan/2')), 'this Nautink reads plan/1'],
      [front((lines) => lines.toSpliced(1, 1, 'nautink: [plan]')), 'is not a plan format'],
      [
        front((lines) => lines.toSpliced(7, 1, 'phase: handoff')),
        'plan.md:8: Front matter "phase"',
      ],
      [front((lines) => lines.toSpliced(6, 1, 'phases: []')), 'Front matter "phases"'],
      [front((lines) => lines.toSpliced(3, 1)), 'plan.md:1: Front matter "source"'],
      [front((lines) => lines.toSpliced(2, 1, 'title: "a "b" c"')), 'plan.md:3: "a "b" c" is'],
    ];
    cases.forEach(([lines, message]) => {
      expect(() => readFrontMatter(lines)).toThrow(PlanFormatError);
      expect(() => readFrontMatter(lines)).toThrow(message);
    });
  });
});

describe('front matter written by Nautink', () => {
  const META: PlanMeta = {
    title: 'Plain title',
    source: 'idea',
    phases: ['brainstorm', 'tasks'],
    phase: 'brainstorm',
    status: 'draft',
    agent: 'claude',
  };

  it('reads back every title as it was typed', () => {
    const titles: string[] = [
      '[WIP]',
      '[WIP] invites',
      '"Quoted"',
      "'single'",
      ' padded ',
      'a: b',
      'Invites #2',
      '# heading-like',
      '{x}',
      '- dash',
      'back\\slash and "quote"',
      'two\nlines',
      "it's fine",
    ];
    titles.forEach((title: string) => {
      const lines: string[] = renderFrontMatter({ ...META, title, source: title });
      expect(readFrontMatter(lines).meta).toMatchObject({ title, source: title });
    });
  });

  it('keeps plain values unquoted', () => {
    const lines: string[] = renderFrontMatter({ ...META, source: 'https://x.test/T-1#a' });
    expect(lines).toContain('title: Plain title');
    expect(lines).toContain('source: https://x.test/T-1#a');
    expect(renderFrontMatter({ ...META, title: '[WIP]' })).toContain('title: "[WIP]"');
  });

  it("reads single quotes the YAML way, '' for one quote", () => {
    expect(
      readFrontMatter(front((lines) => lines.toSpliced(2, 1, "title: 'it''s'"))).meta.title,
    ).toBe("it's");
  });
});

describe('lines and ids', () => {
  it('reads heading levels outside fences only', () => {
    const [heading, open, inside] = scanLines('### Three\n```\n## not a heading');
    expect(heading === undefined ? null : headingLevel(heading)).toBe(3);
    expect(open === undefined ? null : headingLevel(open)).toBeNull();
    expect(inside === undefined ? null : headingLevel(inside)).toBeNull();
  });

  it('marks fences, closing only on the same character and length', () => {
    const lines = scanLines('````md\n```\n~~~~\n````\n## after\n~~~\nopen to the end');
    expect(lines.map((line) => line.fence)).toEqual([
      'open',
      'body',
      'body',
      'close',
      'none',
      'open',
      'body',
    ]);
    expect(lines[0]?.info).toBe('md');
    expect(blockCode(lines, 5)).toBe('open to the end');
  });

  it('splits id comments, and leaves lines without one alone', () => {
    expect(splitIdComment('  Plain text ')).toEqual({ text: 'Plain text', id: null });
    expect(splitIdComment('Text <!--nautink:item n1-->')).toEqual({ text: 'Text', id: 'n1' });
    expect(wholeLineId('text <!-- nautink:item d1 -->')).toBeNull();
    expect(mermaidIdLine('%% nautink:item d1 current')).toEqual({ id: 'd1', extra: 'current' });
    expect(mermaidIdLine('flowchart')).toBeNull();
    expect(unquoteCode(' `a` ')).toBe('a');
    expect(group(/(a)/.exec('a')!, 2)).toBe('');
    expect(unquoteCode('`a` and `b`')).toBe('`a` and `b`');
  });

  it('picks the next free id', () => {
    expect(nextFreeId('n', new Set(['n1', 'n2', 'n4']))).toBe('n3');
  });

  it('turns a bad id into a new item, with a warning', () => {
    const parsed: ParsedItem = {
      item: { kind: 'note', id: '', tag: 'idea', text: 'x', source: null },
      id: 'Bad_Id',
      location: { file: 'brainstorm.md', line: 2 },
    };
    expect(resolveIds([parsed]).problems[0]?.message).toBe(
      '"Bad_Id" is not a valid item id, so this is a new item: it gets the id n1 on the next write.',
    );
  });
});

describe('Mermaid titles and files', () => {
  it('reads a front matter title, quoted or not, and nothing else', () => {
    expect(mermaidTitle('---\ntitle: "Flow"\n---\nflowchart')).toBe('Flow');
    expect(mermaidTitle('---\nconfig: {}\n---\nflowchart')).toBeNull();
    expect(mermaidTitle('---\nconfig: {}')).toBeNull();
    expect(mermaidTitle('flowchart')).toBeNull();
  });

  it('reads a .mmd file with no id line as a new diagram, and warns on an unknown kind', () => {
    const plain = readMermaidFile('flows/a.mmd', 'flowchart\r\n  a --> b');
    expect(plain.items[0]).toMatchObject({
      id: null,
      item: { title: 'a', code: 'flowchart\n  a --> b' },
    });
    const odd = readMermaidFile('b.mmd', '%% nautink:item d4 future\npie');
    expect(odd.items[0]?.item).toMatchObject({ diagramKind: 'target', code: 'pie' });
    expect(odd.problems[0]?.message).toMatch(/"future" is not a diagram kind/);
    expect(readMermaidFile('c.mmd', '%% nautink:item d5 target\npie').problems).toEqual([]);
  });
});

describe('plan.md body', () => {
  const head: string = FRONT.join('\n');

  it('ends a section at the next heading and skips headings inside fences', () => {
    const text: string = `${head}\n## A <!-- nautink:item s1 -->\nBody\n\`\`\`\n## not a heading\n\`\`\`\n# Next\n## B <!-- nautink:item s2 -->`;
    const items = readPlanMarkdown(text).items.map((entry) => entry.item);
    expect(items).toEqual([
      { kind: 'section', id: '', heading: 'A', markdown: 'Body\n```\n## not a heading\n```' },
      { kind: 'section', id: '', heading: 'B', markdown: '' },
    ]);
  });

  it('only reads Mermaid blocks with an id comment just before them', () => {
    const text: string = `${head}\n\`\`\`mermaid\npie\n\`\`\`\n<!-- nautink:item d1 -->\n\n\`\`\`js\nx\n\`\`\`\n<!-- nautink:item d2 -->\n\`\`\`mermaid\n---\ntitle: T\n---\npie\n\`\`\``;
    const items = readPlanMarkdown(text).items;
    expect(items.map((entry) => [entry.id, entry.item.kind])).toEqual([['d2', 'diagram']]);
    expect(items[0]?.item).toMatchObject({ title: 'T' });
  });
});

describe('brainstorm.md', () => {
  it('reads notes by tag and questions, and warns on unknown headings', () => {
    const text: string = [
      '- before any heading',
      '## Risks',
      '- Data loss <!-- nautink:item n1 -->',
      '## Wishes',
      '- not read',
      '## Questions',
      '- Plain question',
      '- [X] Done? Answer:',
      '- [x] Checked without answer',
      '```',
      '- not an item: inside a fence',
      '```',
    ].join('\n');
    const result = readBrainstorm(text);
    expect(result.items.map((entry) => entry.item)).toEqual([
      { kind: 'note', id: '', tag: 'risk', text: 'Data loss', source: null },
      { kind: 'question', id: '', text: 'Plain question', choices: [], answer: null },
      { kind: 'question', id: '', text: 'Done?', choices: [], answer: '' },
      { kind: 'question', id: '', text: 'Checked without answer', choices: [], answer: '' },
    ]);
    expect(result.problems.map((problem) => problem.line)).toEqual([4]);
  });
});

describe('options.md', () => {
  it('reads options with no group, ignores text before any option, warns on a bad status', () => {
    const text: string = [
      'Status: chosen',
      '- Pro: ignored',
      '## Only option <!-- nautink:item o1 -->',
      'Status: maybe',
      '- Pro: fast',
      '- Note: not a point',
      '```',
      '- Con: inside a fence',
      '```',
    ].join('\n');
    const result = readOptions(text);
    expect(result.items.map((entry) => entry.item)).toEqual([
      {
        kind: 'option',
        id: '',
        group: null,
        title: 'Only option',
        status: 'open',
        decision: null,
        pros: ['fast'],
        cons: [],
      },
    ]);
    expect(result.problems[0]?.message).toMatch(/"maybe" is not an option status/);
  });
});

describe('tasks.md and the task graph', () => {
  it('reads fields, warns on a heading with no key, and ignores fields before any task', () => {
    const text: string = [
      '- Assignee: nobody',
      '## Unkeyed task <!-- nautink:item t1 -->',
      '- Assignee:',
      '- Touches: a, , `b`',
      '- Unknown: x',
    ].join('\n');
    const result = readTasks(text);
    expect(result.items[0]?.item).toMatchObject({
      key: '',
      title: 'Unkeyed task',
      assignee: null,
      touches: ['a', 'b'],
    });
    expect(result.problems[0]?.message).toMatch(/has no task key/);
  });

  it('warns on unknown dependencies and reports repeated keys', () => {
    const parsed: ParsedItem[] = readTasks('## T1 · A\n- Depends on: T9\n## T1 · B\n## Note').items;
    expect(checkTaskGraph(parsed).map((problem) => [problem.severity, problem.message])).toEqual([
      ['error', 'Task key T1 is used twice (also on line 1).'],
      ['warning', 'T1 depends on T9, which is not a task.'],
    ]);
  });

  it('finds a cycle that does not start at the first task', () => {
    const parsed: ParsedItem[] = readTasks(
      '## T1 · A\n- Depends on: T2\n## T2 · B\n- Depends on: T3\n## T3 · C\n- Depends on: T2\n## T4 · D\n- Depends on: T3',
    ).items;
    expect(checkTaskGraph(parsed)[0]?.message).toBe(
      'The tasks depend on each other in a circle: T2 → T3 → T2.',
    );
  });
});

describe('layout', () => {
  it('drops unknown frames and missing items, rounds, and writes empty maps', () => {
    const layout = {
      frames: { tasks: { x: 1.4, y: 2.6, w: 10, h: 20 } },
      items: { b: { x: 1, y: 1 }, a: { x: 0, y: 0, w: 5 }, gone: { x: 9, y: 9 } },
    };
    expect(writeLayout(layout, new Set(['a', 'b']))).toBe(
      '{\n  "format": "nautink-layout/1",\n  "frames": {\n    "tasks": { "x": 1, "y": 3, "w": 10, "h": 20 }\n  },\n  "items": {\n    "a": { "x": 0, "y": 0, "w": 5 },\n    "b": { "x": 1, "y": 1 }\n  }\n}\n',
    );
    expect(writeLayout({ frames: {}, items: { c: { x: 0, y: 0, h: 4 } } }, new Set())).toBe(
      '{\n  "format": "nautink-layout/1",\n  "frames": {},\n  "items": {}\n}\n',
    );
  });

  it('reads a broken layout file as empty, with a warning', () => {
    expect(readLayout('{ not json').problems[0]?.message).toMatch(/not a nautink-layout\/1 file/);
    expect(readLayout('{"format":"nautink-layout/2","frames":{},"items":{}}').layout).toEqual({
      frames: {},
      items: {},
    });
  });
});
