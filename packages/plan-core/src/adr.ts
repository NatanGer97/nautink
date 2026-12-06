import { idComment } from './render-items.ts';

import type { OptionItem, Plan, PlanItem } from '@nautink/contracts/plan';

// Decisions (ADR-005): a chosen option is written as an ADR in the repo's ADR folder, in the repo's
// template when it has one, else Context, Decision, Consequences. It starts as `Proposed`.

/** An ADR file name: `012-row-level-tenancy.md`. */
const ADR_FILE: RegExp = /^(\d{3,})-[^/]*\.md$/;
const NUMBER_WIDTH: number = 3;
const MAX_SLUG: number = 60;
const STATUS_LINE: RegExp = /^(\s*-?\s*(?:\*\*)?Status:(?:\*\*)?)\s.*$/i;
const DATE_LINE: RegExp = /^(\s*-?\s*(?:\*\*)?Date:(?:\*\*)?)\s.*$/i;

/** Thrown when an option cannot be recorded as a decision. */
export class DecisionError extends Error {
  override name: string = 'DecisionError';
}

/** What an ADR says. */
export interface AdrContent {
  number: number;
  /** The decision item's id, written after the title line. */
  id: string;
  title: string;
  date: string;
  context: string;
  decision: string;
  consequences: string;
}

/** The next free ADR number after the files in the ADR folder; `000-template.md` counts as 0. */
export function nextAdrNumber(names: readonly string[]): number {
  const numbers: number[] = names.flatMap((name: string) => {
    const found: string | undefined = ADR_FILE.exec(name)?.[1];
    return found === undefined ? [] : [Number(found)];
  });
  return Math.max(0, ...numbers) + 1;
}

/** `ADR-012`. */
export function adrLabel(number: number): string {
  return `ADR-${String(number).padStart(NUMBER_WIDTH, '0')}`;
}

/** `012-row-level-tenancy.md`. */
export function adrFileName(number: number, title: string): string {
  const slug: string =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, MAX_SLUG)
      .replace(/-+$/, '') || 'decision';
  return `${String(number).padStart(NUMBER_WIDTH, '0')}-${slug}.md`;
}

function titleLine(content: AdrContent): string {
  return `# ${adrLabel(content.number)}: ${content.title} ${idComment(content.id)}`;
}

/** The body for a template heading, or `null` to keep the template's own text. */
function bodyFor(heading: string, content: AdrContent): string | null {
  const name: string = heading
    .replace(/^#+\s*/, '')
    .trim()
    .toLowerCase();
  if (name === 'context') {
    return content.context;
  }
  if (name === 'decision') {
    return content.decision;
  }
  return name === 'consequences' ? content.consequences : null;
}

function headerLine(line: string, content: AdrContent): string {
  const status: RegExpExecArray | null = STATUS_LINE.exec(line);
  if (status !== null) {
    return `${String(status[1])} Proposed`;
  }
  const date: RegExpExecArray | null = DATE_LINE.exec(line);
  return date === null ? line : `${String(date[1])} ${content.date}`;
}

/** Fills the repo's template: its title, Status and Date lines, and its known sections. */
function fillTemplate(template: string, content: AdrContent): string {
  const out: string[] = [];
  let isSkipping: boolean = false;
  template.split('\n').forEach((line: string, index: number) => {
    const level: number = /^(#{1,6})\s/.exec(line)?.[1]?.length ?? 0;
    if (index === 0 && level === 1) {
      out.push(titleLine(content));
      return;
    }
    if (level > 0) {
      const body: string | null = bodyFor(line, content);
      out.push(line, ...(body === null ? [] : [body, '']));
      isSkipping = body !== null;
    } else if (!isSkipping) {
      out.push(headerLine(line, content));
    }
  });
  return `${out.join('\n').trimEnd()}\n`;
}

function defaultAdr(content: AdrContent): string {
  return [
    titleLine(content),
    '- **Status:** Proposed',
    `- **Date:** ${content.date}`,
    '',
    '## Context',
    content.context,
    '',
    '## Decision',
    content.decision,
    '',
    '## Consequences',
    content.consequences,
    '',
  ].join('\n');
}

/** The ADR text: the repo's template filled in, or the default layout. */
export function renderAdr(content: AdrContent, template: string | null): string {
  return template === null ? defaultAdr(content) : fillTemplate(template, content);
}

function sectionText(plan: Plan, heading: string): string | null {
  const section: PlanItem | undefined = plan.items.find(
    (item: PlanItem) => item.kind === 'section' && item.heading.toLowerCase() === heading,
  );
  return section?.kind === 'section' && section.markdown !== '' ? section.markdown : null;
}

function bullets(lines: readonly string[]): string {
  return lines.map((line: string) => `- ${line}`).join('\n');
}

function others(plan: Plan, option: OptionItem): OptionItem[] {
  return plan.items.filter(
    (item: PlanItem): item is OptionItem =>
      item.kind === 'option' && item.id !== option.id && item.group === option.group,
  );
}

function contextOf(plan: Plan, option: OptionItem, planPath: string): string {
  const problem: string | null = sectionText(plan, 'problem');
  const choice: string = option.group ?? option.title;
  const considered: string[] = others(plan, option).map((item: OptionItem) => item.title);
  return [
    `From the plan [${plan.meta.title}](${planPath}) (${plan.meta.source}): ${choice}.`,
    ...(problem === null ? [] : ['', problem]),
    ...(considered.length === 0 ? [] : ['', 'Options considered:', bullets(considered)]),
  ].join('\n');
}

function consequencesOf(option: OptionItem): string {
  const lines: string[] = [
    ...option.pros.map((pro: string) => `Good: ${pro}`),
    ...option.cons.map((con: string) => `Bad: ${con}`),
  ];
  return lines.length === 0 ? 'None written yet.' : bullets(lines);
}

function undecidedOption(plan: Plan, optionId: string): OptionItem {
  const option: PlanItem | undefined = plan.items.find((item: PlanItem) => item.id === optionId);
  if (option?.kind !== 'option') {
    throw new DecisionError(`${optionId} is not an option of this plan.`);
  }
  if (option.decision !== null) {
    throw new DecisionError(`${option.title} is already recorded in ${option.decision}.`);
  }
  return option;
}

/** The ADR for choosing `optionId`. Throws `DecisionError` for anything that is not an option. */
export function decisionAdr(
  plan: Plan,
  optionId: string,
  where: { number: number; date: string; planPath: string },
): AdrContent {
  const option: OptionItem = undecidedOption(plan, optionId);
  return {
    number: where.number,
    id: `dec-${option.id}`,
    title: option.title,
    date: where.date,
    context: contextOf(plan, option, where.planPath),
    decision: `Chosen: ${option.title}.`,
    consequences: consequencesOf(option),
  };
}
