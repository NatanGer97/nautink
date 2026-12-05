import type { DiagramItem, OptionItem, Plan, PlanItem, TaskItem } from '@nautink/contracts/plan';

// Handoff (PRD-plan-canvas §7.5): the tasks in dependency order, what is still missing, and the text
// each destination gets: a prompt per task for a coding agent, a plan file for an SDLC pipeline, and
// a GitHub issue body per task. All of it is read from the plan folder alone.

/** Thrown when the plan cannot be handed off as asked. */
export class HandoffError extends Error {
  override name: string = 'HandoffError';
}

/** Where the plan's folder is, relative to the repo, and the repo's own template for plan files. */
export interface HandoffWhere {
  planFolder: string;
}

function tasksOf(plan: Plan): TaskItem[] {
  return plan.items.filter((item: PlanItem): item is TaskItem => item.kind === 'task');
}

/** The tasks in dependency order; plan order among tasks that are ready together. */
export function taskOrder(plan: Plan): TaskItem[] {
  const tasks: TaskItem[] = tasksOf(plan);
  const keys: Set<string> = new Set<string>(tasks.map((task: TaskItem) => task.key));
  const done: Set<string> = new Set<string>();
  const order: TaskItem[] = [];
  while (order.length < tasks.length) {
    const ready: TaskItem | undefined = tasks.find(
      (task: TaskItem) =>
        !done.has(task.key) &&
        task.dependsOn.every((key: string) => done.has(key) || !keys.has(key)),
    );
    if (ready === undefined) {
      throw new HandoffError('The tasks depend on each other in a cycle; fix tasks.md first.');
    }
    done.add(ready.key);
    order.push(ready);
  }
  return order;
}

function optionGroups(plan: Plan): Map<string, OptionItem[]> {
  const groups: Map<string, OptionItem[]> = new Map<string, OptionItem[]>();
  plan.items.forEach((item: PlanItem) => {
    if (item.kind === 'option') {
      const name: string = item.group ?? 'the options';
      groups.set(name, [...(groups.get(name) ?? []), item]);
    }
  });
  return groups;
}

/** What is still missing before handoff: open questions, choices with no option chosen, no tasks. */
export function handoffGaps(plan: Plan): string[] {
  const questions: string[] = plan.items.flatMap((item: PlanItem) =>
    item.kind === 'question' && item.answer === null ? [`Open question: ${item.text}`] : [],
  );
  const choices: string[] = [...optionGroups(plan)].flatMap(([name, options]) =>
    options.some((option: OptionItem) => option.status === 'chosen')
      ? []
      : [`No option chosen for ${name}.`],
  );
  const tasks: string[] = tasksOf(plan).length === 0 ? ['The plan has no tasks.'] : [];
  return [...questions, ...choices, ...tasks];
}

function sectionText(plan: Plan, heading: string): string | null {
  const section: PlanItem | undefined = plan.items.find(
    (item: PlanItem) => item.kind === 'section' && item.heading.toLowerCase() === heading,
  );
  return section?.kind === 'section' && section.markdown.trim() !== ''
    ? section.markdown.trim()
    : null;
}

function chosenLines(plan: Plan): string[] {
  return plan.items.flatMap((item: PlanItem) => {
    if (item.kind !== 'option' || item.status !== 'chosen') {
      return [];
    }
    return [`- ${item.title}${item.decision === null ? '' : ` (${item.decision})`}`];
  });
}

/** The diagrams a task touches: those whose file it names. */
function touchedDiagrams(plan: Plan, task: TaskItem): DiagramItem[] {
  return plan.items.filter(
    (item: PlanItem): item is DiagramItem =>
      item.kind === 'diagram' &&
      task.touches.some((path: string) => path.replace(/`/g, '') === item.file),
  );
}

function diagramBlock(diagram: DiagramItem): string {
  return [
    `### ${diagram.title} (${diagram.file})`,
    '```mermaid',
    diagram.code.trimEnd(),
    '```',
  ].join('\n');
}

function bullets(lines: readonly string[], none: string): string {
  return lines.length === 0 ? none : lines.map((line: string) => `- ${line}`).join('\n');
}

function code(path: string): string {
  return `\`${path.replace(/`/g, '')}\``;
}

/** The context every task carries: the problem and what was decided. */
function planContext(plan: Plan): string[] {
  const decided: string[] = chosenLines(plan);
  return [
    '## Context',
    sectionText(plan, 'problem') ?? `See plan.md (source: ${plan.meta.source}).`,
    '',
    '## Decision',
    decided.length === 0
      ? (sectionText(plan, 'decision') ?? 'No decision recorded.')
      : decided.join('\n'),
  ];
}

function taskDetails(plan: Plan, task: TaskItem): string[] {
  const diagrams: DiagramItem[] = touchedDiagrams(plan, task);
  return [
    '## Depends on',
    task.dependsOn.length === 0 ? 'Nothing: you can start now.' : task.dependsOn.join(', '),
    '',
    '## Files it touches',
    bullets(task.touches.map(code), 'Not listed.'),
    ...(diagrams.length === 0 ? [] : ['', '## Diagrams', ...diagrams.map(diagramBlock)]),
    '',
    '## Acceptance',
    task.acceptance === '' ? 'Not written yet: ask the user before you start.' : task.acceptance,
  ];
}

/** The prompt for a coding agent that starts the task. */
export function taskPrompt(plan: Plan, task: TaskItem, where: HandoffWhere): string {
  const branch: string = `plan/${plan.slug}-${task.key.toLowerCase()}`;
  return [
    `# ${task.key} · ${task.title}`,
    '',
    `You are implementing one task of the plan "${plan.meta.title}". The whole plan is in ${code(where.planFolder)}; read its plan.md first.`,
    '',
    ...planContext(plan),
    '',
    ...taskDetails(plan, task),
    '',
    `Start on a new branch (\`git switch -c ${branch}\`). Write the failing test first, make it pass, then run the project's checks.`,
    '',
  ].join('\n');
}

/**
 * Nautink's plan file format (the repo's `/execute-plan` format, `docs/agents/skills/plan-writer.md`).
 * A repo sets its own with `docs/plans/.nautink-template.md`, using the same `{{fields}}`.
 */
export const PLAN_FILE_TEMPLATE: string = `issue: none

# {{title}}

## Context

{{context}}

_Untracked — no issue. Progress lives in this file's checkboxes. Made with Nautink from {{planFolder}}._

## Target

{{target}}

## Out of scope

{{outOfScope}}

## Tasks

{{tasks}}

## Definition of done

The items in [\`docs/plans/README.md\`](README.md), plus this plan's acceptance criteria.

## Open questions

{{openQuestions}}
`;

function planFileTask(task: TaskItem): string {
  const after: string = task.dependsOn.length === 0 ? 'none' : task.dependsOn.join(', ');
  return [
    `- [ ] **${task.key} — ${task.title}**`,
    `  - context - \`depends on ${after}; assignee ${task.assignee ?? 'anyone'}\``,
    `  - Files: ${task.touches.length === 0 ? 'not listed' : task.touches.map(code).join(', ')}`,
    `  - Red: a test that checks: ${task.acceptance || 'the acceptance, once written'}`,
    '  - Verify: the narrowest test command, then the full check',
    `  - Acceptance: ${task.acceptance || 'not written yet'}`,
  ].join('\n');
}

function planFileFields(plan: Plan, where: HandoffWhere): Map<string, string> {
  const questions: string[] = plan.items.flatMap((item: PlanItem) =>
    item.kind === 'question' && item.answer === null ? [item.text] : [],
  );
  const decided: string[] = chosenLines(plan);
  return new Map<string, string>([
    ['title', plan.meta.title],
    [
      'context',
      `${sectionText(plan, 'problem') ?? 'See the plan folder.'}\n\nSource: ${plan.meta.source}`,
    ],
    ['target', sectionText(plan, 'decision') ?? (decided.join('\n') || plan.meta.title)],
    ['outOfScope', sectionText(plan, 'out of scope') ?? 'Nothing noted.'],
    ['tasks', taskOrder(plan).map(planFileTask).join('\n') || 'No tasks yet.'],
    ['openQuestions', bullets(questions, 'None.')],
    ['planFolder', code(where.planFolder)],
    ['source', plan.meta.source],
  ]);
}

/** The plan file for an SDLC pipeline, in the repo's template or Nautink's. */
export function planFileText(plan: Plan, where: HandoffWhere, template: string | null): string {
  const fields: Map<string, string> = planFileFields(plan, where);
  return (template ?? PLAN_FILE_TEMPLATE).replace(/\{\{(\w+)\}\}/g, (...[, found]: string[]) => {
    const name: string = String(found);
    const value: string | undefined = fields.get(name);
    if (value === undefined) {
      const known: string = [...fields.keys()].join(', ');
      throw new HandoffError(`The plan file template uses {{${name}}}; known fields: ${known}.`);
    }
    return value;
  });
}

/** The body of the GitHub issue for a task; `issues` maps task keys to issues already created. */
export function issueBody(
  plan: Plan,
  task: TaskItem,
  where: HandoffWhere & { issues: ReadonlyMap<string, string> },
): string {
  const after: string[] = task.dependsOn.map(
    (key: string) => `- [ ] ${where.issues.get(key) ?? key} ${key}`,
  );
  return [
    `Task ${task.key} of the plan **${plan.meta.title}** (${code(where.planFolder)}).`,
    '',
    ...planContext(plan),
    '',
    '## Depends on',
    after.length === 0 ? 'Nothing.' : after.join('\n'),
    ...issueTail(task),
  ].join('\n');
}

function issueTail(task: TaskItem): string[] {
  return [
    '',
    '## Touches',
    bullets(task.touches.map(code), 'Not listed.'),
    '',
    '## Acceptance',
    task.acceptance || 'Not written yet.',
    '',
    `Assignee in the plan: ${task.assignee ?? 'anyone'}.`,
    '',
  ];
}
