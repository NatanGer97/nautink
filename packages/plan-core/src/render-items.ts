import { PLAN_FORMAT } from '@nautink/contracts/plan';

import type {
  DiagramItem,
  NoteItem,
  NoteTag,
  OptionItem,
  PlanMeta,
  QuestionItem,
  SectionItem,
  TaskItem,
} from '@nautink/contracts/plan';

// Each item as its file holds it (ADR-005). Every form here reads back to the same item; the round
// trip tests in `write-plan.test.ts` hold the readers and these writers to that.

/** The `##` heading in `brainstorm.md` that each note tag sits under. */
export const TAG_HEADINGS: Readonly<Record<NoteTag, string>> = {
  goal: 'Goals',
  constraint: 'Constraints',
  risk: 'Risks',
  finding: 'Findings',
  idea: 'Ideas',
};

export const QUESTIONS_HEADING: string = 'Questions';

export function idComment(id: string): string {
  return `<!-- nautink:item ${id} -->`;
}

export function renderNote(item: NoteItem): string {
  const source: string = item.source === null ? '' : ` Source: \`${item.source}\``;
  return `- ${item.text}${source} ${idComment(item.id)}`;
}

export function renderQuestion(item: QuestionItem): string {
  const box: string = item.answer === null ? '[ ]' : '[x]';
  const choices: string = item.choices.length === 0 ? '' : ` Choices: ${item.choices.join(', ')}`;
  const answer: string = item.answer === null ? '' : ` Answer: ${item.answer}`;
  return `- ${box} ${item.text}${choices}${answer} ${idComment(item.id)}`;
}

export function renderOption(item: OptionItem): string[] {
  return [
    `## ${item.title} ${idComment(item.id)}`,
    item.decision === null
      ? `Status: ${item.status}`
      : `Status: ${item.status}, see ${item.decision}`,
    ...item.pros.map((pro: string) => `- Pro: ${pro}`),
    ...item.cons.map((con: string) => `- Con: ${con}`),
  ];
}

export function renderTask(item: TaskItem): string[] {
  const touches: string = item.touches.join(', ');
  return [
    `## ${item.key} · ${item.title} ${idComment(item.id)}`,
    `- Depends on: ${item.dependsOn.length === 0 ? 'none' : item.dependsOn.join(', ')}`,
    `- Assignee: ${item.assignee ?? ''}`.trimEnd(),
    `- Touches: ${touches}`.trimEnd(),
    `- Acceptance: ${item.acceptance}`.trimEnd(),
  ];
}

export function renderSection(item: SectionItem): string[] {
  const body: string[] = item.markdown === '' ? [] : item.markdown.split('\n');
  return [`## ${item.heading} ${idComment(item.id)}`, ...body];
}

/** A diagram as a Mermaid block in `plan.md`, with its id comment on the line before. */
export function renderPlanDiagram(item: DiagramItem): string[] {
  return [idComment(item.id), '```mermaid', ...item.code.split('\n'), '```'];
}

/** A diagram's `.mmd` file: the id line, then the code. */
export function renderMermaidFile(item: DiagramItem): string {
  const kind: string = item.diagramKind === 'current' ? ' current' : '';
  const code: string = item.code.endsWith('\n') ? item.code : `${item.code}\n`;
  return `%% nautink:item ${item.id}${kind}\n${code}`;
}

/** `plan.md`'s front matter, `---` lines included. */
/**
 * A front matter value as written: plain when it reads back as typed, else double-quoted with JSON
 * escapes, which YAML reads the same way (`[WIP]`, `a: b`, `#2`, a quote or space at either end).
 */
function frontValue(value: string): string {
  const isPlain: boolean =
    value === value.trim() &&
    !/^[-?:,[\]{}#&*!|>'"%@`]/.test(value) &&
    !/: |:$| #|[\n\r\t]/.test(value);
  return isPlain ? value : JSON.stringify(value);
}

export function renderFrontMatter(meta: PlanMeta): string[] {
  return [
    '---',
    `nautink: ${PLAN_FORMAT}`,
    `title: ${frontValue(meta.title)}`,
    `source: ${frontValue(meta.source)}`,
    `phases: [${meta.phases.join(', ')}]`,
    `phase: ${meta.phase}`,
    `status: ${meta.status}`,
    `agent: ${meta.agent}`,
    '---',
  ];
}
